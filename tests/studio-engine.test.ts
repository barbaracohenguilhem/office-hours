import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioEngine } from '../src/studio-engine.ts';

function advanceToReview(engine:StudioEngine){engine.tick(480-engine.state.minute);assert.equal(engine.state.phase,'review');}
function nextDay(engine:StudioEngine){advanceToReview(engine);assert.equal(engine.act({type:'next-day'}).ok,true);}
function project(engine:StudioEngine){return engine.state.projects.find(p=>p.status==='active'||p.status==='review')!;}

test('a new studio is immediately productive, named separately from its founder',()=>{
 const e=new StudioEngine(undefined,'Copper Studio');assert.equal(e.state.name,'Copper Studio');assert.equal(e.state.workers[0].name,'Alex');assert.equal(e.state.workers[0].projectId,'starter-project');assert.equal(e.state.briefs.filter(b=>!b.flagship).length,3);
 e.tick(300);assert.equal(project(e).status,'review');const cash=e.state.cash;const r=e.act({type:'deliver',projectId:project(e).id});assert.equal(r.ok,true);assert.equal(e.state.cash,cash+650);assert.equal(e.state.delivered,1);
 assert.equal(e.act({type:'deliver',projectId:'starter-project'}).ok,false);assert.equal(e.state.cash,cash+650);
});
test('tick reaches one closing review, charges bills once, and never runs the next day',()=>{
 const e=new StudioEngine();e.tick(480*5);assert.equal(e.state.day,1);assert.equal(e.state.minute,480);assert.equal(e.state.phase,'review');assert.equal(e.state.cash,1315);e.tick(1000);assert.equal(e.state.cash,1315);assert.equal(e.state.reviews.length,1);assert.equal(e.act({type:'place',kind:'plant',col:0,row:0,rotation:0}).ok,false);e.act({type:'next-day'});assert.equal(e.state.day,2);assert.equal(e.state.minute,0);assert.equal(e.state.phase,'playing');
});
test('layouts enforce footprint, entry and a walkable route to every object',()=>{
 const e=new StudioEngine();assert.equal(e.canPlace('desk',5,3,0).ok,false);assert.equal(e.canPlace('desk',1,1,0).ok,false);assert.equal(e.canPlace('plant',0,4,0).ok,false);assert.equal(e.canPlace('desk',5,2,1).ok,true);
 e.state.cash=10000;assert.equal(e.act({type:'place',kind:'plant',col:0,row:3,rotation:0}).ok,true);assert.equal(e.act({type:'place',kind:'plant',col:1,row:4,rotation:0}).ok,false);
 const before=e.state.cash;assert.equal(e.act({type:'move',id:'coffee-start',col:0,row:4,rotation:0}).ok,false);assert.equal(e.state.cash,before);
});
test('staff need capacity, named hires cannot be duplicated, and active desks cannot be sold',()=>{
 const e=new StudioEngine();assert.equal(e.act({type:'hire',id:'maya'}).ok,true);assert.equal(e.act({type:'hire',id:'maya'}).ok,false);assert.equal(e.act({type:'hire',id:'theo'}).ok,false);assert.equal(e.act({type:'sell',id:'desk-spare'}).ok,false);
 const w=e.state.workers.find(w=>w.id==='maya')!;assert.ok(w.deskId);const cash=e.state.cash;assert.equal(e.act({type:'dismiss',id:w.id}).ok,true);assert.equal(e.state.cash,cash-105);assert.equal(e.act({type:'dismiss',id:'founder'}).ok,false);
});
test('bids use the visible score and consume winning and losing briefs exactly once',()=>{
 const e=new StudioEngine();const b=e.state.briefs[0];const p=e.previewBid(b.id,'full','balanced')!;assert.equal(p.wins,true);assert.equal(e.act({type:'bid',briefId:b.id,scope:'full',approach:'balanced'}).ok,p.wins);assert.equal(e.state.projects.at(-1)?.fee,p.fee);assert.equal(e.act({type:'bid',briefId:b.id,scope:'full',approach:'balanced'}).ok,false);
 e.state.reputation=0;for(const w of e.state.workers)for(const k of ['design','analysis','engineering','people']as const)w.skills[k]=1;const lost=e.state.briefs[0];const preview=e.previewBid(lost.id,'premium','quality')!;assert.equal(preview.wins,false);assert.equal(e.act({type:'bid',briefId:lost.id,scope:'premium',approach:'quality'}).ok,false);assert.equal(e.state.rivalWins,1);assert.equal(e.state.briefs.some(b=>b.id===lost.id),false);
});
test('all purchased briefs stay purchased after reload and reservations stay assigned',()=>{
 const e=new StudioEngine();e.state.reputation=100;for(const b of [...e.state.briefs]){if(e.state.projects.filter(p=>p.status==='active').length===3)e.state.projects[0].status='delivered';e.act({type:'bid',briefId:b.id,scope:'lean',approach:'value'});}assert.equal(e.state.briefs.filter(b=>!b.flagship).length,0);const loaded=new StudioEngine(e.save());assert.equal(loaded.state.briefs.filter(b=>!b.flagship).length,0);assert.equal(loaded.state.briefs.filter(b=>b.flagship).length,1);assert.equal(loaded.state.projects.length,e.state.projects.length);
});
test('specialists improve actual output and rest pauses an assignment without losing it',()=>{
 const alone=new StudioEngine(),team=new StudioEngine();team.act({type:'hire',id:'maya'});team.act({type:'assign',workerId:'maya',projectId:'starter-project'});alone.tick(100);team.tick(100);assert.ok(project(team).workDone>project(alone).workDone*2);
 const maya=team.state.workers.find(w=>w.id==='maya')!;maya.fatigue=65;team.act({type:'break',workerId:'maya'});const prev=project(team).workDone;team.tick(30);assert.equal(maya.projectId,'starter-project');assert.ok(maya.fatigue<65);assert.ok(project(team).workDone-prev<8);assert.equal(team.act({type:'break',workerId:'maya'}).ok,true);assert.equal(maya.onBreak,false);
});
test('crunch trades actual quality and fatigue for speed; craft improves quality',()=>{
 const a=new StudioEngine(),b=new StudioEngine();a.act({type:'policy',policy:'crunch'});b.act({type:'policy',policy:'craft'});a.tick(100);b.tick(100);assert.ok(project(a).workDone>project(b).workDone);assert.ok(a.state.workers[0].fatigue>b.state.workers[0].fatigue);assert.ok(project(a).qualitySum/project(a).qualityWeight<project(b).qualitySum/project(b).qualityWeight);
});
test('manual work consumes time, has a finite daily use and accepts no invalid result',()=>{
 const e=new StudioEngine();assert.equal(e.act({type:'manual',projectId:'starter-project',quality:NaN}).ok,false);assert.equal(e.state.minute,0);assert.equal(e.act({type:'manual',projectId:'starter-project',quality:1}).ok,true);assert.equal(e.state.minute,60);assert.ok(project(e).workDone>=26);const before=project(e).workDone;assert.equal(e.act({type:'manual',projectId:'starter-project',quality:1}).ok,false);assert.equal(project(e).workDone,before);assert.equal(e.state.minute,60);
});
test('deadline misses are settled once and completed work still needs delivery',()=>{
 const e=new StudioEngine();const p=project(e);p.deadline=100;e.tick(100);assert.equal(p.status,'lost');assert.equal(e.state.missed,1);assert.equal(e.state.reputation,30);assert.equal(e.state.workers[0].projectId,null);e.tick(100);assert.equal(e.state.missed,1);
 const ready=new StudioEngine();ready.tick(300);project(ready).deadline=305;ready.tick(5);assert.equal(project(ready),undefined);assert.equal(ready.state.delivered,0);
});
test('quality promises require rework, which adds work and keeps its deadline',()=>{
 const e=new StudioEngine();e.tick(300);const p=project(e);p.qualitySum=p.qualityWeight*55;assert.equal(e.act({type:'deliver',projectId:p.id}).ok,false);const deadline=p.deadline,total=p.workTotal;assert.equal(e.act({type:'rework',projectId:p.id}).ok,true);assert.equal(p.deadline,deadline);assert.ok(p.workTotal>total);e.act({type:'policy',policy:'craft'});e.tick(180);assert.equal(p.status,'review');assert.ok(p.qualitySum/p.qualityWeight>=p.requiredQuality);
});
test('one negotiation reduces commission and persists its limit through reload',()=>{
 const e=new StudioEngine();const p=project(e);const deadline=p.deadline;assert.equal(e.act({type:'negotiate',projectId:p.id}).ok,true);assert.equal(p.deadline,deadline+480);assert.equal(p.fee,585);const loaded=new StudioEngine(e.save());assert.equal(loaded.act({type:'negotiate',projectId:p.id}).ok,false);
});
test('incidents appear during work, survive reload, resolve once and expire without cascades',()=>{
 const e=new StudioEngine();nextDay(e);e.tick(120);assert.ok(e.state.incident);const loaded=new StudioEngine(e.save());assert.equal(loaded.state.incident?.id,e.state.incident?.id);const rep=loaded.state.reputation;assert.equal(loaded.act({type:'incident',optionId:'boundaries'}).ok,true);assert.equal(loaded.state.reputation,rep-2);assert.equal(loaded.act({type:'incident',optionId:'boundaries'}).ok,false);loaded.tick(360);assert.equal(loaded.state.logs.filter(l=>l.id==='incident-day-2').length,1);
 const exp=new StudioEngine();nextDay(exp);const oldrep=exp.state.reputation;exp.tick(480);assert.equal(exp.state.reputation,oldrep-3);assert.equal(exp.state.incident,null);assert.equal(exp.state.day,2);
});
test('a salary crisis can be rescued once; unpaid bills after rescue produce a closed state',()=>{
 const e=new StudioEngine();e.state.cash=0;advanceToReview(e);assert.equal(e.act({type:'next-day'}).ok,false);assert.equal(e.act({type:'loan'}).ok,true);assert.equal(e.state.debt,1560);assert.equal(e.act({type:'loan'}).ok,false);assert.equal(e.act({type:'next-day'}).ok,true);e.state.cash=0;e.tick(480);assert.equal(e.state.debt,1480);assert.equal(e.act({type:'next-day'}).ok,true);assert.equal(e.state.phase,'closed');const cash=e.state.cash;assert.equal(e.act({type:'loan'}).ok,false);assert.equal(e.act({type:'continue'}).ok,false);e.tick(400);assert.equal(e.state.cash,cash);
});
test('staff give two warnings before resigning, while the founder stays',()=>{
 const e=new StudioEngine();e.act({type:'hire',id:'maya'});e.state.cash=10000;e.act({type:'policy',policy:'crunch'});e.state.workers.forEach(w=>w.morale=1);e.tick(480);assert.equal(e.state.workers.find(w=>w.id==='maya')?.warningDays,1);e.act({type:'next-day'});e.tick(480);assert.equal(e.state.workers.find(w=>w.id==='maya')?.warningDays,2);e.act({type:'next-day'});e.tick(480);assert.equal(e.state.workers.some(w=>w.id==='maya'),false);assert.equal(e.state.workers.some(w=>w.founder),true);
});
test('expansion gates and the 20-day goal produce real outcomes and endless continuation',()=>{
 const e=new StudioEngine();assert.equal(e.act({type:'expand'}).ok,false);e.state.delivered=2;e.state.cash=5000;assert.equal(e.act({type:'expand'}).ok,true);assert.equal(e.getSnapshot().cols,8);assert.equal(e.state.cash,4300);
 e.state.delivered=7;e.state.revenue=7600;e.state.reputation=65;e.tick(300);e.act({type:'deliver',projectId:'starter-project'});assert.equal(e.state.phase,'won');assert.equal(e.act({type:'continue'}).ok,true);assert.equal(e.state.wonCelebrated,true);assert.equal(e.state.phase,'playing');e.state.day=20;e.tick(480);e.act({type:'next-day'});assert.equal(e.state.day,21);
 const failed=new StudioEngine();failed.state.day=20;failed.tick(480);assert.equal(failed.state.phase,'review');failed.act({type:'next-day'});assert.equal(failed.state.phase,'closed');
});
test('untrusted saves are bounded, recover a founder and never execute incident payloads',()=>{
 const e=new StudioEngine({day:NaN,minute:Infinity,cash:NaN,workers:[{id:'maya',salary:-999999,skills:{design:9999}}],furniture:[{id:'x',kind:'desk',col:0,row:4}],projects:[{id:'broken'}],logs:Array(200).fill({id:'repeat',text:'x'.repeat(1000)}),incident:{id:'evil',options:[{id:'free-money'}]}});
 assert.ok(Number.isFinite(e.state.cash));assert.equal(e.state.day,1);assert.equal(e.state.minute,0);assert.ok(e.state.workers.some(w=>w.founder));assert.ok(e.state.workers.every(w=>w.salary>=0));assert.ok(e.state.workers.every(w=>w.skills.design<=10));assert.equal(e.state.incident,null);assert.ok(e.state.logs.length<=120);assert.doesNotThrow(()=>new StudioEngine(e.save()));
});

test('a legal campaign wins through hiring, matching work and meeting real commitments',()=>{
 const e=new StudioEngine();e.act({type:'hire',id:'maya'});e.act({type:'assign',workerId:'maya',projectId:'starter-project'});e.act({type:'assign',workerId:'founder',projectId:null});
 for(let guard=0;guard<600&&e.state.phase!=='closed'&&e.state.phase!=='won';guard++){
  const s=e.state;
  if(s.phase==='review'){if(s.cash<0&&!s.debtUsed)e.act({type:'loan'});e.act({type:'next-day'});continue;}
  if(s.incident){const opt=['gift','listen','restore','mediate','decline','audit'].find(id=>s.incident!.options.some(o=>o.id===id));if(opt)e.act({type:'incident',optionId:opt});if(s.phase!=='playing')continue;}
  if(s.day>=3&&s.cash>1400&&!s.workers.some(w=>w.id==='noah')){if(e.getSnapshot().capacity<3)e.act({type:'place',kind:'desk',col:3,row:3,rotation:0});e.act({type:'hire',id:'noah'});}
  if(s.delivered>=2&&s.cash>2000&&s.expansion===0)e.act({type:'expand'});
  for(const p of [...s.projects])if(p.status==='review'){const r=e.act({type:'deliver',projectId:p.id});if(!r.ok&&p.rework<3){e.act({type:'policy',policy:'craft'});e.act({type:'rework',projectId:p.id});}}
  if(s.phase!=='playing')continue;
  for(const w of s.workers){if(w.projectId)continue;const current=s.projects.filter(p=>p.status==='active'&&!s.workers.some(x=>x.projectId===p.id)).sort((a,b)=>w.skills[b.brief.skill]-w.skills[a.brief.skill])[0];if(current){e.act({type:'assign',workerId:w.id,projectId:current.id});continue;}
   if(s.projects.filter(p=>p.status==='active'||p.status==='review').length>=3)continue;
   const offer=s.briefs.map(b=>({b,p:e.previewBid(b.id,'full','balanced')!})).filter(x=>x.p.wins&&x.p.quality<=55+w.skills[x.b.skill]*5-5).sort((a,b)=>w.skills[b.b.skill]/b.p.work*b.p.fee-w.skills[a.b.skill]/a.p.work*a.p.fee)[0];
   if(offer&&e.act({type:'bid',briefId:offer.b.id,scope:'full',approach:'balanced'}).ok){const p=s.projects.find(p=>p.brief.id===offer.b.id)!;for(const other of s.workers)if(other.id!==w.id&&other.projectId===p.id)e.act({type:'assign',workerId:other.id,projectId:null});e.act({type:'assign',workerId:w.id,projectId:p.id});}}
  e.tick(30);
 }
 assert.equal(e.state.phase,'won');assert.ok(e.state.day<=20);assert.ok(e.state.delivered>=8);assert.ok(e.state.revenue>=8000);assert.ok(e.state.reputation>=65);assert.equal(e.state.debtUsed,false);assert.equal(e.state.missed,0);
});
test('legal overspending and ignored promises exhaust the rescue credit and close the studio',()=>{
 const e=new StudioEngine();for(const action of [{type:'place',kind:'meeting',col:3,row:2,rotation:0},{type:'place',kind:'server',col:2,row:3,rotation:0},{type:'place',kind:'desk',col:0,row:0,rotation:0},{type:'hire',id:'maya'},{type:'policy',policy:'crunch'}]as const)assert.equal(e.act(action).ok,true);
 let rescued=false;for(let day=1;day<=12&&e.state.phase!=='closed';day++){e.tick(480);if(e.state.cash<0&&!e.state.debtUsed){assert.equal(e.act({type:'loan'}).ok,true);rescued=true;}e.act({type:'next-day'});}
 assert.equal(rescued,true);assert.equal(e.state.phase,'closed');assert.ok(e.state.missed>=1);assert.equal(e.state.delivered,0);
});
test('saved identifiers cannot collide with the next purchased item',()=>{
 const e=new StudioEngine();const raw=JSON.parse(e.save());raw.serial=1;raw.furniture[2].id='furniture-900';const loaded=new StudioEngine(raw);assert.ok(loaded.state.serial>900);assert.equal(loaded.act({type:'place',kind:'plant',col:0,row:0,rotation:0}).ok,true);assert.equal(new Set(loaded.state.furniture.map(f=>f.id)).size,loaded.state.furniture.length);
});

test('build undo and redo reverse place, move, and sell with exact cash and desk invariants',()=>{
 const e=new StudioEngine();
 assert.equal(e.getSnapshot().canUndoBuild,false);
 assert.equal(e.getSnapshot().canRedoBuild,false);
 assert.equal(e.act({type:'undo-build'}).ok,false);
 assert.equal(e.act({type:'redo-build'}).ok,false);

 // Place -> Undo -> Redo
 const startCash=e.state.cash;
 const startCount=e.state.furniture.length;
 assert.equal(e.act({type:'place',kind:'desk',col:0,row:0,rotation:0}).ok,true);
 const placed=e.state.furniture.at(-1)!;
 assert.equal(e.state.cash,startCash-240);
 assert.equal(e.getSnapshot().canUndoBuild,true);
 assert.equal(e.getSnapshot().canRedoBuild,false);

 assert.equal(e.act({type:'undo-build'}).ok,true);
 assert.equal(e.state.cash,startCash);
 assert.equal(e.state.furniture.length,startCount);
 assert.equal(e.getSnapshot().canUndoBuild,false);
 assert.equal(e.getSnapshot().canRedoBuild,true);

 assert.equal(e.act({type:'redo-build'}).ok,true);
 assert.equal(e.state.cash,startCash-240);
 assert.equal(e.state.furniture.at(-1)?.id,placed.id);
 assert.equal(e.getSnapshot().canUndoBuild,true);
 assert.equal(e.getSnapshot().canRedoBuild,false);

 // Move -> Undo -> Redo
 assert.equal(e.act({type:'move',id:placed.id,col:0,row:2,rotation:1}).ok,true);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.col,0);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.row,2);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.rotation,1);

 assert.equal(e.act({type:'undo-build'}).ok,true);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.col,0);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.row,0);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.rotation,0);

 assert.equal(e.act({type:'redo-build'}).ok,true);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.row,2);
 assert.equal(e.state.furniture.find(f=>f.id===placed.id)?.rotation,1);

 // Sell -> Undo -> Redo (preserving original id and assignDesks)
 const cashBeforeSell=e.state.cash;
 const founderBefore=e.state.workers[0].deskId;
 assert.equal(e.act({type:'sell',id:'desk-founder'}).ok,true);
 assert.equal(e.state.cash,cashBeforeSell+Math.round(240*0.6));
 assert.equal(e.state.furniture.some(f=>f.id==='desk-founder'),false);
 assert.ok(e.state.workers[0].deskId && e.state.workers[0].deskId!=='desk-founder');

 assert.equal(e.act({type:'undo-build'}).ok,true);
 assert.equal(e.state.cash,cashBeforeSell);
 const restoredDesk=e.state.furniture.find(f=>f.id==='desk-founder');
 assert.ok(restoredDesk);
 assert.equal(restoredDesk.col,1);
 assert.equal(restoredDesk.row,1);
 assert.ok(e.state.workers[0].deskId);
 assert.ok(founderBefore);

 // Redo sell -> Undo sell -> New build action clears redo stack
 assert.equal(e.getSnapshot().canRedoBuild,true);
 assert.equal(e.act({type:'redo-build'}).ok,true);
 assert.equal(e.state.furniture.some(f=>f.id==='desk-founder'),false);
 assert.equal(e.act({type:'undo-build'}).ok,true);
 assert.equal(e.state.furniture.some(f=>f.id==='desk-founder'),true);
 assert.equal(e.getSnapshot().canRedoBuild,true);
 assert.equal(e.act({type:'place',kind:'plant',col:5,row:4,rotation:0}).ok,true);
 assert.equal(e.getSnapshot().canRedoBuild,false);

 // Save schema remains unchanged and does not persist build history
 const saved=JSON.parse(e.save());
 assert.equal('undoStack' in saved,false);
 assert.equal('redoStack' in saved,false);
 const reloaded=new StudioEngine(saved);
 assert.equal(reloaded.getSnapshot().canUndoBuild,false);
 assert.equal(reloaded.getSnapshot().canRedoBuild,false);
});

test('undo sell fails gracefully on insufficient cash or occupied footprint, and undo move checks layoutValid',()=>{
 const e=new StudioEngine();
 assert.equal(e.act({type:'sell',id:'coffee-start'}).ok,true);
 const resale=Math.round(130*0.6);
 // Insufficient cash
 e.state.cash=resale-1;
 assert.equal(e.act({type:'undo-build'}).ok,false);
 assert.equal(e.state.furniture.some(f=>f.id==='coffee-start'),false);
 assert.equal(e.getSnapshot().canUndoBuild,true);

 // Occupied footprint blocks restoring sold item
 e.state.cash=1000;
 e.state.furniture.push({id:'blocker',kind:'plant',col:5,row:0,rotation:0});
 assert.equal(e.act({type:'undo-build'}).ok,false);
 assert.equal(e.state.furniture.some(f=>f.id==='coffee-start'),false);

 // Clearing blocker allows undo to succeed
 e.state.furniture=e.state.furniture.filter(f=>f.id!=='blocker');
 assert.equal(e.act({type:'undo-build'}).ok,true);
 assert.equal(e.state.furniture.some(f=>f.id==='coffee-start'),true);

 // Move undo checks layoutValid if prior tile is now blocked
 assert.equal(e.act({type:'move',id:'coffee-start',col:4,row:0,rotation:0}).ok,true);
 e.state.furniture.push({id:'move-blocker',kind:'plant',col:5,row:0,rotation:0});
 assert.equal(e.act({type:'undo-build'}).ok,false);
 assert.equal(e.state.furniture.find(f=>f.id==='coffee-start')?.col,4);
});

test('tick and non-build actions clear build undo and redo stacks',()=>{
 // Tick clears stacks
 const e1=new StudioEngine();
 assert.equal(e1.act({type:'place',kind:'plant',col:0,row:0,rotation:0}).ok,true);
 assert.equal(e1.act({type:'place',kind:'plant',col:5,row:4,rotation:0}).ok,true);
 assert.equal(e1.act({type:'undo-build'}).ok,true);
 assert.equal(e1.getSnapshot().canUndoBuild,true);
 assert.equal(e1.getSnapshot().canRedoBuild,true);
 e1.tick(1);
 assert.equal(e1.getSnapshot().canUndoBuild,false);
 assert.equal(e1.getSnapshot().canRedoBuild,false);

 // Hiring a worker clears stacks
 const e2=new StudioEngine();
 assert.equal(e2.act({type:'place',kind:'plant',col:0,row:0,rotation:0}).ok,true);
 assert.equal(e2.getSnapshot().canUndoBuild,true);
 assert.equal(e2.act({type:'hire',id:'maya'}).ok,true);
 assert.equal(e2.getSnapshot().canUndoBuild,false);
 assert.equal(e2.getSnapshot().canRedoBuild,false);

 // Expanding floor clears stacks
 const e3=new StudioEngine();
 e3.state.delivered=2;
 e3.state.cash=2000;
 assert.equal(e3.act({type:'place',kind:'plant',col:0,row:0,rotation:0}).ok,true);
 assert.equal(e3.getSnapshot().canUndoBuild,true);
 assert.equal(e3.act({type:'expand'}).ok,true);
 assert.equal(e3.getSnapshot().canUndoBuild,false);

 // Loan (cash mutation) clears stacks
 const e4=new StudioEngine();
 assert.equal(e4.act({type:'place',kind:'plant',col:0,row:0,rotation:0}).ok,true);
 assert.equal(e4.getSnapshot().canUndoBuild,true);
 assert.equal(e4.act({type:'loan'}).ok,true);
 assert.equal(e4.getSnapshot().canUndoBuild,false);
});

test('populated studio with 60 furniture, 9 workers, 83 projects and 48 arcs produces identical end-of-day save state across clock-out and minute-by-minute ticks',()=>{
 function makePopulated(){
  const e=new StudioEngine(),s=e.state;
  s.expansion=2;s.day=12;s.minute=0;s.cash=50000;s.reputation=70;s.delivered=10;s.revenue=12000;s.wonCelebrated=true;
  s.furniture=[
   {id:'desk-founder',kind:'desk',col:1,row:0,rotation:0},{id:'desk-2',kind:'desk',col:3,row:0,rotation:0},{id:'desk-3',kind:'desk',col:5,row:0,rotation:0},
   {id:'desk-4',kind:'desk',col:7,row:0,rotation:0},{id:'desk-5',kind:'desk',col:1,row:2,rotation:0},{id:'desk-6',kind:'desk',col:3,row:2,rotation:0},
   {id:'desk-7',kind:'desk',col:5,row:2,rotation:0},{id:'desk-8',kind:'desk',col:7,row:2,rotation:0},{id:'desk-9',kind:'desk',col:1,row:4,rotation:0},
   {id:'meeting-1',kind:'meeting',col:3,row:4,rotation:0},{id:'lounge-1',kind:'lounge',col:5,row:4,rotation:0},{id:'server-1',kind:'server',col:7,row:4,rotation:0},
   {id:'coffee-start',kind:'coffee',col:8,row:4,rotation:0},
  ];
  for(let i=0;s.furniture.length<60;i++)s.furniture.push({id:`plant-${i}`,kind:'plant',col:i%10,row:6,rotation:0});
  for(const id of ['maya','theo','jules','leon','imani','noah','sora','eli'])assert.equal(e.act({type:'hire',id}).ok,true);
  s.projects=[];
  for(let i=0;i<80;i++)s.projects.push({id:`proj-done-${i}`,brief:{id:`brief-done-${i}`,client:s.life.clients[i%s.life.clients.length].name,title:`Delivered ${i}`,description:'Done.',skill:(['design','analysis','engineering','people']as const)[i%4],work:80,fee:800,quality:70,deadlineDays:3,closes:480,rival:'Form Bureau',rivalScore:45,requirements:[]},scope:'full',approach:'balanced',workDone:80,workTotal:80,qualitySum:6400,qualityWeight:80,deadline:480*5,fee:800,requiredQuality:70,status:'delivered',rework:0,manualDay:0,contributions:{founder:20,maya:25,theo:20,jules:15}});
  for(let i=0;i<3;i++)s.projects.push({id:`proj-active-${i}`,brief:{id:`brief-active-${i}`,client:s.life.clients[i].name,title:`Active ${i}`,description:'Work.',skill:(['design','analysis','engineering']as const)[i],work:400,fee:2400,quality:72,deadlineDays:5,closes:480*15,rival:'Form Bureau',rivalScore:45,requirements:[]},scope:'full',approach:'balanced',workDone:10,workTotal:400,qualitySum:750,qualityWeight:10,deadline:480*20,fee:2400,requiredQuality:72,status:'active',rework:0,manualDay:0,contributions:{founder:5,maya:5}});
  s.workers.forEach((w,i)=>{w.deskId=s.furniture[i].id;w.projectId=`proj-active-${i%3}`;w.onBreak=i===8;});
  s.stories={version:1,arcs:Array.from({length:48},(_,i)=>({id:`story-mentorship-${100+i}`,kind:'mentorship'as const,step:2,status:'resolved'as const,workerId:s.workers[i%9].id,partnerId:s.workers[(i+1)%9].id,projectId:null,client:null,rival:null,startedDay:3,nextAt:0,dueAt:0,path:['protect-time','lesson-complete'],memories:[{day:3,title:'Memory',text:'Done',tone:'good'as const}],baseline:10,skill:'design'as const})),moments:[],lastStartedDay:11,culture:{care:2,craft:2,voice:2}};
  assert.equal(e.act({type:'train',workerId:'noah',skill:'engineering'}).ok,true);
  assert.equal(s.furniture.length,60);assert.equal(s.workers.length,9);assert.equal(s.projects.length,83);assert.equal(s.stories.arcs.length,48);
  return e;
 }
 const burst=makePopulated(),stepped=makePopulated();
 burst.tick(480);
 for(let m=0;m<480;m++)stepped.tick(1);
 assert.equal(burst.state.phase,'review');
 assert.equal(burst.save(),stepped.save());
 assert.ok(burst.state.projects.slice(-3).every(p=>p.workDone>10));
 assert.equal(burst.state.life.sessions.length,0);
 assert.ok(burst.state.careers.find(c=>c.workerId==='eli')!.rest>0);
});
