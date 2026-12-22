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

test('write skips backup reads inside the 60-second window and skips unchanged writes',()=>{
 let now=1_000_000;const data=new Map<string,string>();
 const reads=new Map<string,number>(),writes=new Map<string,number>();
 const bump=(m:Map<string,number>,k:string)=>m.set(k,(m.get(k)??0)+1);
 const store={
  getItem:(k:string)=>{bump(reads,k);return data.get(k)??null;},
  setItem:(k:string,v:string)=>{bump(writes,k);data.set(k,v);},
  removeItem:(k:string)=>{data.delete(k);},
 };
 const vault=new SaveVault('office',()=>store,()=>now);
 const backupKey=vault.key+'-backups';
 const a=raw('A'),b=raw('B'),c=raw('C'),d=raw('D'),e=raw('E');
 vault.write(a);
 vault.write(b);
 assert.equal(parseGame(vault.backups()[0].raw,'office').name,'A');

 reads.clear();writes.clear();
 now+=10_000;
 assert.equal(vault.write(c).ok,true);
 assert.equal(reads.get(backupKey)??0,0);
 assert.equal(writes.get(backupKey)??0,0);
 assert.equal(writes.get(vault.key),1);

 reads.clear();writes.clear();
 now+=10_000;
 const same=vault.write(c);
 assert.equal(same.ok,true);
 assert.equal(same.at,1_010_000);
 assert.equal(reads.get(backupKey)??0,0);
 assert.equal(writes.size,0);

 reads.clear();writes.clear();
 now+=10_000;
 assert.equal(vault.write(d,{checkpoint:true}).ok,true);
 assert.equal(reads.get(backupKey),1);
 assert.equal(writes.get(backupKey),1);
 assert.equal(parseGame(vault.backups()[0].raw,'office').name,'C');

 reads.clear();writes.clear();
 now+=61_000;
 assert.equal(vault.write(e).ok,true);
 assert.equal(reads.get(backupKey),1);
 assert.equal(writes.get(backupKey),1);
 assert.equal(parseGame(vault.backups()[0].raw,'office').name,'D');
});

test('external storage changes and clear() invalidate SaveVault cache',()=>{
 let now=1_000_000;const data=new Map<string,string>();
 let primaryWrites=0;
 const store={
  getItem:(k:string)=>data.get(k)??null,
  setItem:(k:string,v:string)=>{if(k==='office-hours-save-v1')primaryWrites++;data.set(k,v);},
  removeItem:(k:string)=>{data.delete(k);},
 };
 const vault=new SaveVault('office',()=>store,()=>now);
 const a=raw('A'),b=raw('B'),ext=raw('External');
 vault.write(a);now+=61_000;vault.write(b);
 const backupBefore=vault.backups()[0].raw;

 // External corruption must invalidate cache even when writing the same string 'b'
 data.set(vault.key,'{corrupt');
 primaryWrites=0;
 assert.equal(vault.write(b).ok,true);
 assert.equal(primaryWrites,1);
 assert.equal(parseGame(vault.read()!,'office').name,'B');
 assert.equal(vault.backups()[0].raw,backupBefore);

 // External valid modification must invalidate cache and preserve the external save as backup
 data.set(vault.key,ext);
 now+=61_000;
 primaryWrites=0;
 assert.equal(vault.write(b).ok,true);
 assert.equal(primaryWrites,1);
 assert.equal(parseGame(vault.backups()[0].raw,'office').name,'External');

 // clear() must reset cache so writing 'b' again actually writes to storage
 vault.clear();
 primaryWrites=0;
 assert.equal(vault.write(b).ok,true);
 assert.equal(primaryWrites,1);
 assert.equal(parseGame(vault.read()!,'office').name,'B');
});

test('Simulation.serialize respects skipSync flag',()=>{
 const sim=new Simulation();
 let syncs=0;
 sim.setOfficeSync(()=>{syncs++;});
 sim.serialize();
 assert.equal(syncs,1);
 sim.serialize(true);
 assert.equal(syncs,1);
 sim.serialize(false);
 assert.equal(syncs,2);
});
