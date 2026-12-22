import assert from 'node:assert/strict';
import {test} from 'node:test';
import {SaveVault,parseGame,exportGame,lastSaved} from '../src/save-vault.ts';
import {Simulation} from '../src/simulation.ts';
import {StudioEngine} from '../src/studio-engine.ts';

function setup(){let now=1_000_000;const data=new Map<string,string>();let fail='';const store={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{if(k===fail)throw new Error('Quota exceeded');data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};const vault=new SaveVault('office',()=>store,()=>now);return {vault,data,store,advance:()=>now+=61_000,fail:(key:string)=>fail=key};}
function raw(name='Alex'){const sim=new Simulation();sim.state.name=name;return sim.serialize();}

test('primary legacy key stays compatible and timestamp matches only that save',()=>{
 const {vault,data}=setup();data.set(vault.key,raw());assert.ok(vault.read());assert.equal(vault.info().at,null);
 assert.equal(vault.write(raw()).ok,true);assert.equal(vault.info().at,1_000_000);
 data.set(vault.key,raw('Other'));const fresh=new SaveVault('office',()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);},removeItem:k=>{data.delete(k);}}));assert.equal(fresh.info().at,null);
});

test('rolling backups are spaced, distinct, bounded and keep the previous valid primary',()=>{
 const {vault,advance}=setup();vault.write(raw('A'));vault.write(raw('B'));
 assert.equal(parseGame(vault.backups()[0].raw,'office').name,'A');
 vault.write(raw('C'));assert.equal(vault.backups().length,1);
 for(const name of ['D','E','F','G']){advance();vault.write(raw(name));}
 assert.equal(vault.backups().length,3);assert.equal(parseGame(vault.backups()[0].raw,'office').name,'F');
 const copies=JSON.stringify(vault.backups());vault.write(raw('G'));assert.equal(JSON.stringify(vault.backups()),copies);
});

test('corrupt primary cannot poison a recovery copy',()=>{
 const {vault,data,advance}=setup();vault.write(raw('A'));advance();vault.write(raw('B'));
 const copy=vault.backups()[0];data.set(vault.key,'{broken');assert.equal(vault.read(),null);assert.equal(vault.hasPrimary(),true);
 vault.write(raw('C'));assert.equal(vault.backups()[0].raw,copy.raw);
 assert.equal(vault.write(copy.raw,{protect:true}).ok,true);
 assert.equal(parseGame(vault.backups()[0].raw,'office').name,'C');assert.equal(parseGame(vault.read()!,'office').name,'A');
});

test('failed writes do not claim success or change primary; protected replace aborts on backup failure',()=>{
 const {vault,fail,advance}=setup();vault.write(raw('A'));advance();fail(vault.key);
 const status=vault.write(raw('B'));assert.equal(status.ok,false);assert.equal(status.at,1_000_000);assert.match(lastSaved(status),/Save failed/);assert.equal(parseGame(vault.read()!,'office').name,'A');
 fail(vault.key+'-backups');assert.equal(vault.write(raw('B'),{protect:true}).ok,false);assert.equal(parseGame(vault.read()!,'office').name,'A');
});

test('export/import round-trips both modes and rejects other modes, future versions, oversize and malformed data',()=>{
 const office=raw(),studio=new StudioEngine().save();
 assert.equal(parseGame(exportGame(office,'office'),'office').name,'Alex');
 assert.equal(parseGame(exportGame(studio,'studio'),'studio').cash,1400);
 assert.throws(()=>parseGame(exportGame(studio,'studio'),'office'),/Independent/);
 assert.throws(()=>parseGame('{bad','office'),/valid save JSON/);
 assert.throws(()=>parseGame(JSON.stringify({format:'office-hours-save',mode:'office',version:2,state:JSON.parse(office)}),'office'),/version/);
 assert.throws(()=>parseGame(' '.repeat(1_000_001),'office'),/1 MB/);
 assert.throws(()=>parseGame(studio,'office'),/supported save/);
 const closed=JSON.parse(studio);closed.phase='closed';assert.doesNotThrow(()=>parseGame(JSON.stringify(closed),'studio'));
});

test('storage denial is handled without discarding exportable in-memory progress',()=>{
 const vault=new SaveVault('office',()=>{throw new Error('Storage blocked');});
 assert.equal(vault.read(),null);assert.deepEqual(vault.backups(),[]);assert.equal(vault.write(raw()).ok,false);assert.match(exportGame(raw(),'office'),/office-hours-save/);
});

test('import preparation validates without writing and mode stores remain separate',()=>{
 const {vault,data,store}=setup();vault.write(raw('Keep'));const before=JSON.stringify([...data]);
 parseGame(exportGame(raw('Import'),'office'),'office');assert.equal(JSON.stringify([...data]),before);
 const studio=new SaveVault('studio',()=>store);studio.write(new StudioEngine().save());assert.equal(parseGame(vault.read()!,'office').name,'Keep');assert.ok(studio.read());
});

test('supports five distinct named slots per mode with strict cross-mode isolation',()=>{
 const {vault:office,store}=setup();
 const studio=new SaveVault('studio',()=>store);
 for(const id of [1,2,3,4,5] as const){
  const sim=new Simulation();sim.state.name=`Office-${id}`;sim.state.day=id;sim.state.money=100*id;
  assert.equal(office.write(sim.serialize(),{slotId:id,label:`Career ${id}`}).ok,true);
  const eng=new StudioEngine(undefined,`Studio-${id}`);eng.state.day=id+1;eng.state.cash=1000*id;
  assert.equal(studio.write(eng.save(),{slotId:id,label:`Venture ${id}`}).ok,true);
 }
 assert.equal(office.occupiedCount(),5);assert.equal(office.findEmptySlot(),null);
 assert.equal(studio.occupiedCount(),5);assert.equal(studio.findEmptySlot(),null);
 for(const id of [1,2,3,4,5] as const){
  assert.equal(office.selectSlot(id),true);
  const o=parseGame(office.read()!,'office');
  assert.equal(o.name,`Office-${id}`);assert.equal(o.day,id);assert.equal(o.money,100*id);
  assert.equal(office.getSlot(id).label,`Career ${id}`);
  assert.equal(studio.selectSlot(id),true);
  const s=parseGame(studio.read()!,'studio');
  assert.equal(s.name,`Studio-${id}`);assert.equal(s.day,id+1);assert.equal(s.cash,1000*id);
  assert.equal(studio.getSlot(id).label,`Venture ${id}`);
 }
});

test('rename, duplicate, and delete slots preserve data and fall back safely when active slot is deleted',()=>{
 const {vault,store}=setup();
 const s1=new Simulation();s1.state.name='First';s1.state.day=4;s1.state.money=420;
 vault.write(s1.serialize(),{slotId:1,label:'Main Story'});
 assert.equal(vault.renameSlot(1,'Day 4 Run').ok,true);
 const fresh=new SaveVault('office',()=>store);
 assert.equal(fresh.getSlot(1).label,'Day 4 Run');
 const dup=fresh.duplicateSlot(1);
 assert.equal(dup.ok,true);assert.equal(dup.slotId,2);
 assert.equal(parseGame(fresh.read(2)!,'office').name,'First');
 assert.equal(parseGame(fresh.read(2)!,'office').money,420);
 assert.equal(fresh.occupiedCount(),2);
 // Delete active slot 1 -> should fall back to occupied slot 2
 assert.equal(fresh.activeSlotId,1);
 const del1=fresh.deleteSlot(1);
 assert.equal(del1.ok,true);assert.equal(del1.nextActiveSlotId,2);
 assert.equal(fresh.activeSlotId,2);assert.equal(fresh.read(1),null);assert.equal(fresh.findEmptySlot(),1);
 // Delete last remaining slot 2 -> falls back to slot 1
 const del2=fresh.deleteSlot(2);
 assert.equal(del2.ok,true);assert.equal(del2.nextActiveSlotId,1);
 assert.equal(fresh.occupiedCount(),0);assert.equal(fresh.read(),null);
});

test('legacy single-key saves migrate into Slot 1 with backups and meta intact, even if index write fails',()=>{
 for(const mode of ['office','studio'] as const){
  const data=new Map<string,string>();
  const baseKey=mode==='office'?'office-hours-save-v1':'office-hours-independent-v1';
  const payload=mode==='office'?raw('LegacyPlayer'):new StudioEngine(undefined,'Legacy Studio').save();
  const backupPayload=mode==='office'?raw('OlderPlayer'):new StudioEngine(undefined,'Older Studio').save();
  data.set(baseKey,payload);
  data.set(baseKey+'-backups',JSON.stringify([{raw:backupPayload,at:500_000}]));
  // Compute matching meta via a temporary write on another map, or verify unknown-time when absent
  let blockIndex=true;
  const store={
   getItem:(k:string)=>data.get(k)??null,
   setItem:(k:string,v:string)=>{if(blockIndex&&k===baseKey+'-slots')throw new Error('QuotaExceededError');data.set(k,v);},
   removeItem:(k:string)=>{data.delete(k);}
  };
  const vault=new SaveVault(mode,()=>store);
  // Even when index write fails, legacy save and backups stay intact and readable in Slot 1
  assert.equal(vault.read(),payload);
  assert.equal(vault.backups().length,1);
  assert.equal(data.get(baseKey),payload);
  assert.equal(data.has(baseKey+'-slots'),false);
  // Once storage allows writing the index, Slot 1 is indexed with zero data loss
  blockIndex=false;
  const slots=vault.listSlots();
  assert.equal(data.has(baseKey+'-slots'),true);
  assert.equal(slots[0].occupied,true);
  assert.equal(slots[0].summary?.name,mode==='office'?'LegacyPlayer':'Legacy Studio');
  assert.equal(slots[0].backupCount,1);
  assert.equal(vault.backups(1).length,1);
 }
});

test('per-slot rolling backups stay isolated across slots',()=>{
 const {vault,advance}=setup();
 vault.write(raw('S1-A'),{slotId:1});advance();vault.write(raw('S1-B'),{slotId:1});
 vault.selectSlot(2);
 vault.write(raw('S2-A'),{slotId:2});advance();vault.write(raw('S2-B'),{slotId:2});
 assert.equal(vault.backups(1).length,1);assert.equal(parseGame(vault.backups(1)[0].raw,'office').name,'S1-A');
 assert.equal(vault.backups(2).length,1);assert.equal(parseGame(vault.backups(2)[0].raw,'office').name,'S2-A');
});

test('QuotaExceededError trims inactive slot backups first and degrades gracefully without corrupting existing slots',()=>{
 let now=1_000_000;
 const data=new Map<string,string>();
 let maxBytes=Infinity;
 const totalBytes=()=>[...data.entries()].reduce((sum,[k,v])=>sum+k.length+v.length,0);
 const store={
  getItem:(k:string)=>data.get(k)??null,
  setItem:(k:string,v:string)=>{
   const prev=data.get(k)?.length??0;
   const nextTotal=totalBytes()-prev+(data.has(k)?0:k.length)+v.length;
   if(nextTotal>maxBytes){const err=new Error('QuotaExceededError');err.name='QuotaExceededError';throw err;}
   data.set(k,v);
  },
  removeItem:(k:string)=>{data.delete(k);}
 };
 const vault=new SaveVault('office',()=>store,()=>now);
 // Create Slot 1 with 3 rolling backups
 vault.write(raw('S1-1'),{slotId:1});
 for(const n of ['S1-2','S1-3','S1-4']){now+=61_000;vault.write(raw(n),{slotId:1});}
 assert.equal(vault.backups(1).length,3);
 // Switch to Slot 2 and write initial save
 vault.selectSlot(2);
 now+=61_000;
 vault.write(raw('S2-1'),{slotId:2});
 // Cap storage right above current usage so writing S2-2 (with backup) hits quota unless S1's backups are trimmed
 maxBytes=totalBytes()+200;
 now+=61_000;
 const status=vault.write(raw('S2-2'),{slotId:2});
 assert.equal(status.ok,true);
 assert.equal(status.backupOK,false);
 assert.ok(vault.backups(1).length<3,'expected inactive slot 1 backups to be trimmed');
 assert.equal(parseGame(vault.read(1)!,'office').name,'S1-4');
 assert.equal(parseGame(vault.read(2)!,'office').name,'S2-2');
 // Now simulate completely exhausted quota -> write fails cleanly with clear message and leaves readable slots intact
 maxBytes=0;
 now+=61_000;
 const failed=vault.write(raw('S2-3'),{slotId:2});
 assert.equal(failed.ok,false);
 assert.match(failed.error??'',/storage is full/i);
 assert.equal(parseGame(vault.read(1)!,'office').name,'S1-4');
 assert.equal(parseGame(vault.read(2)!,'office').name,'S2-2');
});
