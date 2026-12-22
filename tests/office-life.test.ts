import assert from 'node:assert/strict';
import { Simulation, COWORKERS } from '../src/simulation.ts';
import { OfficeLife } from '../src/office-life.ts';
import { sanitizeOfficeLife } from '../src/office-life-state.ts';
import { CASE_DEFINITIONS } from '../src/office-cases.ts';
let count=0;
function test(name:string,run:()=>void){run();count++;process.stdout.write(`PASS ${name}\n`);}
function living(xp=0){const sim=new Simulation();sim.state.xp=xp;return{sim,life:new OfficeLife(sim)};}
function tomorrow(sim:Simulation){if(sim.state.phase==='office')sim.endDay();sim.goHome();sim.nextDay();if(sim.state.phase==='ending')sim.continueEndless();}

test('snapshots are pure and private check-ins persist once',()=>{
 const {sim,life}=living(),before=JSON.stringify(sim.state);life.getSnapshot();life.getSnapshot();assert.equal(JSON.stringify(sim.state),before);
 assert.equal(life.act({type:'chat',npcId:'maya',topic:'coffee'}).ok,true);
 const dm=life.getSnapshot().chats.filter(c=>c.channel==='maya');assert.equal(dm.length,2);assert.equal(dm[0].speaker,sim.state.name);assert.equal(dm[1].speaker,'Maya');
 const after=JSON.stringify(sim.state);assert.equal(life.act({type:'chat',npcId:'maya',topic:'coffee'}).ok,false);assert.equal(JSON.stringify(sim.state),after);
 const resumed=new OfficeLife(new Simulation(JSON.parse(sim.save())));assert.equal(resumed.getSnapshot().chats.filter(c=>c.channel==='maya').length,2);
});

test('legacy late and closed saves get no retroactive story penalties',()=>{
 const old=new Simulation();old.state.minute=900;old.state.relations.maya=80;const saved=JSON.parse(old.save());const sim=new Simulation(saved),life=new OfficeLife(sim);
 assert.equal(sim.state.reputation,saved.reputation);assert.equal(life.getSnapshot().cases[0].status,'open');assert.ok(sim.state.officeLife!.cases[0].deadline>sim.state.minute);assert.ok(life.getSnapshot().coworkers.find(c=>c.id==='maya')!.trust>=50);
 const closed=new Simulation();closed.endDay();closed.goHome();const rep=closed.state.reputation;const upgraded=new OfficeLife(closed);
 assert.equal(closed.state.reputation,rep);assert.equal(upgraded.getSnapshot().cases.length,0);closed.nextDay();assert.equal(upgraded.getSnapshot().cases.length,2);
});

test('replies resolve one case and consequences reach counterpart memories once',()=>{
 const {sim,life}=living(),id=life.getSnapshot().cases[0].id;
 assert.equal(life.act({type:'reply',id,choice:'recover'}).ok,true);assert.equal(life.getSnapshot().cases[0].status,'resolved');
 const sent=life.getSnapshot().chats.find(c=>c.id===`${id}-reply`)!;assert.equal(sent.speaker,sim.state.name);assert.match(sent.body,/I’m coming over/);
 const before=JSON.stringify(sim.state);assert.equal(life.act({type:'case',id,choice:'improvise'}).ok,false);assert.equal(JSON.stringify(sim.state),before);
 tomorrow(sim);const rivalry=sim.state.officeLife!.colleagues.theo.rivalry;assert.ok(rivalry>8);assert.ok(life.getSnapshot().coworkers.find(c=>c.id==='theo')!.memories.some(m=>/competition/.test(m)));
 const restored=new Simulation(JSON.parse(sim.save())),resumed=new OfficeLife(restored);resumed.sync();assert.equal(restored.state.officeLife!.colleagues.theo.rivalry,rivalry);assert.equal(resumed.getSnapshot().journal.filter(n=>n.id===`${id}-callback`).length,1);
});

test('missed decisions settle before early payroll and cannot penalize twice',()=>{
 const {sim,life}=living();const summary=sim.endDay().summary!;assert.equal(life.getSnapshot().cases[0].status,'missed');assert.equal(summary.reputation,Math.round(sim.state.reputation));
 const before=JSON.stringify(sim.state);life.sync();assert.equal(JSON.stringify(sim.state),before);
 const second=living();second.sim.tick(240);assert.equal(second.life.getSnapshot().cases[0].status,'missed');const rep=second.sim.state.reputation;second.life.sync();assert.equal(second.sim.state.reputation,rep);
});

test('coworkers move, collaborate and remember without player interactions',()=>{
 const {sim,life}=living(),bond=sim.state.officeLife!.bonds['maya-theo'];sim.tick(60);assert.equal(life.getSnapshot().coworkers.find(c=>c.id==='maya')!.station,'meeting');
 sim.tick(60);assert.ok(life.getSnapshot().chats.some(m=>m.id==='d1-routine-planning'));sim.tick(80);assert.equal(life.getSnapshot().coworkers.find(c=>c.id==='maya')!.station,'lounge');
 sim.tick(20);assert.ok(sim.state.officeLife!.bonds['maya-theo']>bond);assert.ok(life.getSnapshot().coworkers.find(c=>c.id==='theo')!.memories.some(m=>/lunch/.test(m)));
 const restored=new Simulation(JSON.parse(sim.save())),resumed=new OfficeLife(restored),before=JSON.stringify(restored.state);resumed.sync();assert.equal(JSON.stringify(restored.state),before);restored.tick(215);
 assert.deepEqual(restored.state.officeLife!.routineEvents,['planning','lunch','review','handover']);assert.equal(new Set(resumed.getSnapshot().chats.map(c=>c.id)).size,resumed.getSnapshot().chats.length);
});

test('delegated work is reserved, completes in game time and is paid once',()=>{
 const {sim,life}=living(610),task=sim.state.tasks.find(t=>t.action==='report')!,money=sim.state.money;sim.state.dailyStats.support=.1;
 assert.equal(life.act({type:'delegate',taskId:task.id,npcId:'theo'}).ok,true);const work=sim.state.officeLife!.delegated[0];assert.equal(task.done,false);assert.equal(sim.state.money,money);assert.ok(work.due>sim.state.minute);assert.equal(sim.act('report',1).ok,false);
 sim.tick(work.due-sim.state.minute-.1);assert.equal(task.done,false);sim.tick(.1);assert.equal(task.done,true);assert.equal(work.status,'complete');assert.ok(sim.state.money>money);assert.equal(sim.state.dailyStats.support,.1);
 const after=sim.state.money;life.sync();sim.finishDelegatedTask(task.id,1);assert.equal(sim.state.money,after);const resumed=new OfficeLife(new Simulation(JSON.parse(sim.save())));assert.equal(resumed.getSnapshot().management.delegated[0].status,'complete');
});

test('work due at five is included in the closing statement',()=>{
 const {sim,life}=living(610),task=sim.state.tasks[0];assert.equal(life.act({type:'delegate',taskId:task.id,npcId:'leon'}).ok,true);const work=sim.state.officeLife!.delegated[0];work.due=1020;
 const result=sim.tick(480)!;assert.equal(task.done,true);assert.equal(result.summary!.completed,1);assert.equal(result.summary!.bonus,Math.round(task.reward*(.25+work.quality*.75)));assert.equal(sim.state.phase,'summary');
});

test('delegation checks trust, aptitude and head versus lead responsibility',()=>{
 const rookie=living();assert.equal(rookie.life.act({type:'delegate',taskId:rookie.sim.state.tasks[0].id,npcId:'leon'}).ok,false);
 const match=living(610),other=living(610);match.life.act({type:'delegate',taskId:match.sim.state.tasks.find(t=>t.action==='report')!.id,npcId:'theo'});other.life.act({type:'delegate',taskId:other.sim.state.tasks.find(t=>t.action==='report')!.id,npcId:'jules'});assert.ok(match.sim.state.officeLife!.delegated[0].quality>other.sim.state.officeLife!.delegated[0].quality);
 const guarded=living(610);guarded.sim.state.officeLife!.colleagues.maya.trust=5;assert.equal(guarded.life.act({type:'delegate',taskId:guarded.sim.state.tasks[0].id,npcId:'maya'}).ok,false);
 const head=living(980);for(let i=0;i<4;i++)assert.equal(head.life.act({type:'delegate',taskId:head.sim.state.tasks[i].id,npcId:COWORKERS[i].id}).ok,true);assert.match(head.life.getSnapshot().management.briefing,/four assignments/);
 const lead=living(610);lead.life.act({type:'delegate',taskId:lead.sim.state.tasks[0].id,npcId:'leon'});lead.life.act({type:'delegate',taskId:lead.sim.state.tasks[1].id,npcId:'jules'});assert.equal(lead.life.act({type:'delegate',taskId:lead.sim.state.tasks[2].id,npcId:'theo'}).ok,false);
});

test('department heads receive more daily operating budget',()=>{
 const head=living(980),lead=living(610);tomorrow(head.sim);tomorrow(lead.sim);assert.equal(head.sim.state.officeLife!.budget-lead.sim.state.officeLife!.budget,25);
});

test('focus improves two assignments then expires',()=>{
 const normal=living(),focused=living();assert.equal(focused.life.act({type:'focus'}).ok,true);assert.equal(focused.life.act({type:'focus'}).ok,false);assert.ok(focused.sim.act('inbox',.7).quality!>normal.sim.act('inbox',.7).quality!);assert.equal(focused.sim.state.officeLife!.focusRemaining,1);focused.sim.act('printer',.7);assert.equal(focused.sim.state.officeLife!.focusRemaining,0);focused.sim.act('archive',.7);assert.equal(focused.sim.state.officeLife!.focusRemaining,0);
});

test('policies change cost, quality, team budget and daily morale',()=>{
 const craft=living(610),balanced=living(610),growth=living(610);assert.equal(craft.life.act({type:'policy',policy:'craft'}).ok,true);assert.equal(growth.life.act({type:'policy',policy:'growth'}).ok,true);assert.ok(craft.sim.getActionCost('report')>balanced.sim.getActionCost('report'));assert.ok(craft.sim.act('report',.7).quality!>balanced.sim.act('report',.7).quality!);
 const gb=growth.sim.state.officeLife!.budget;growth.sim.act('report',.7);assert.equal(growth.sim.state.officeLife!.budget-gb,5);const bm=balanced.sim.state.officeLife!.morale,gm=growth.sim.state.officeLife!.morale;tomorrow(balanced.sim);tomorrow(growth.sim);assert.ok(balanced.sim.state.officeLife!.morale-bm>growth.sim.state.officeLife!.morale-gm);
});

test('a negotiated deadline uses real time and exactly one budget charge',()=>{
 const {sim,life}=living(610),d=sim.state.officeLife!,deadline=d.cases[0].deadline,budget=d.budget;assert.equal(life.act({type:'negotiate'}).ok,true);assert.equal(d.cases[0].deadline,deadline+75);assert.equal(d.budget,budget-20);assert.equal(sim.state.minute,550);const before=JSON.stringify(sim.state);assert.equal(life.act({type:'negotiate'}).ok,false);assert.equal(JSON.stringify(sim.state),before);
});

test('a physical delivery requires pickup and travel, then unlocks evidence',()=>{
 const {sim,life}=living();tomorrow(sim);tomorrow(sim);const id=life.getSnapshot().cases.find(c=>c.id.includes('duplicate-shipment'))!.id;assert.equal(life.act({type:'case',id,choice:'carry-packet'}).ok,false);assert.equal(life.act({type:'physical',activity:'carry'}).ok,true);assert.equal(life.act({type:'physical',activity:'carry'}).ok,false);assert.equal(life.act({type:'department',department:'operations'}).ok,true);assert.equal(life.act({type:'physical',activity:'carry'}).ok,true);assert.equal(life.act({type:'case',id,choice:'carry-packet'}).ok,true);assert.equal(life.act({type:'physical',activity:'carry'}).ok,false);
});

test('day-two work commitment uses evening time and changes next-day social dynamics',()=>{
 const {sim,life}=living();tomorrow(sim);const id=life.getSnapshot().cases.find(c=>c.id.includes('dinner-or-deadline'))!.id;assert.equal(life.act({type:'case',id,choice:'stay-late'}).ok,true);assert.equal(sim.state.officeLife!.eveningMinutes,90);assert.ok(life.getSnapshot().calendar.some(e=>e.id==='evening-handover'));assert.ok(sim.state.social<49);
 sim.endDay();sim.goHome();assert.equal(sim.state.minute,1170);assert.equal(sim.state.officeLife!.eveningMinutes,0);life.sync();sim.goHome();assert.equal(sim.state.minute,1170);const restored=new Simulation(JSON.parse(sim.save())),resumed=new OfficeLife(restored);assert.equal(restored.state.minute,1170);restored.nextDay();assert.ok(restored.state.officeLife!.colleagues.theo.rivalry>=18);assert.ok(resumed.getSnapshot().coworkers.find(c=>c.id==='maya')!.memories.some(m=>/back|support|idea/i.test(m)));
});

test('new save data keeps decor and drops invalid cases and reservations',()=>{
 const {sim,life}=living();life.act({type:'decorate',layout:'social',palette:'ink',desk:'creative'});life.act({type:'physical',activity:'carry'});const saved=JSON.parse(sim.save());saved.officeLife.budget=Infinity;saved.officeLife.bonds['maya-theo']=999;saved.officeLife.cases.push({id:'d1-invalid',day:1,definition:999});saved.officeLife.delegated.push({taskId:'missing',day:1,npcId:'maya',due:540,status:'working',quality:1});
 const restored=new Simulation(saved),resumed=new OfficeLife(restored);assert.deepEqual(resumed.getSnapshot().room,{layout:'social',palette:'ink',desk:'creative'});assert.equal(restored.state.officeLife!.carryingPacket,true);assert.ok(Number.isFinite(restored.state.officeLife!.budget));assert.equal(restored.state.officeLife!.bonds['maya-theo'],100);assert.equal(restored.state.officeLife!.cases.some(c=>c.definition===999),false);assert.equal(restored.state.officeLife!.delegated.length,0);
});

test('every authored choice resolves and persists through its next-day consequence',()=>{
 for(const def of CASE_DEFINITIONS)for(const option of def.choices){const {sim,life}=living(980),d=sim.state.officeLife!;sim.state.money=1000;d.budget=500;d.department=option.requiresDepartment??'studio';d.packetDelivered=true;for(const col of Object.values(d.colleagues))col.trust=90;d.cases=[{id:`d1-${def.id}`,day:1,definition:CASE_DEFINITIONS.indexOf(def),deadline:def.deadline,status:'open',choice:'',callbackDone:false,read:false}];const result=life.act({type:'case',id:d.cases[0].id,choice:option.id});assert.equal(result.ok,true,`${def.id}/${option.id}: ${result.message}`);const restored=new Simulation(JSON.parse(sim.save())),resumed=new OfficeLife(restored);assert.equal(restored.state.officeLife!.cases[0].choice,option.id);tomorrow(restored);assert.ok(resumed.getSnapshot().journal.some(n=>n.id===`d1-${def.id}-callback`));for(const stat of ['energy','stress','social','reputation'] as const)assert.ok(restored.state[stat]>=0&&restored.state[stat]<=100);}
});

test('upgraded campaign supports decisions, every task, friends, evenings and endless play',()=>{
 const {sim,life}=living();for(let day=1;day<=7;day++){assert.equal(sim.state.day,day);for(const c of life.getSnapshot().cases){const choice=c.choices.find(c=>!c.disabled)!;assert.ok(choice);assert.equal(life.act({type:'case',id:c.id,choice:choice.id}).ok,true);}for(const npc of COWORKERS)assert.equal(sim.chooseDialogue(npc.id,0).ok,true);for(const task of [...sim.state.tasks]){if(sim.state.hunger<55&&!sim.state.dailyStats.lunch)assert.equal(sim.act('lunch').ok,true);if(sim.state.energy<50&&sim.state.dailyStats.coffee<2)assert.equal(sim.act('coffee').ok,true);if(sim.state.energy<30&&sim.state.dailyStats.relax<2)assert.equal(sim.act('relax').ok,true);const result=sim.act(task.action,.9);assert.equal(result.ok,true,`day${day}/${task.action} at ${sim.state.minute}: ${result.message}`);}assert.ok(sim.state.tasks.every(t=>t.done));sim.tick(Math.max(0,975-sim.state.minute));sim.endDay();sim.goHome();assert.equal(sim.act('cook').ok,true);assert.equal(sim.act('read').ok,true);assert.equal(sim.act('exercise').ok,true);if(day<7){sim.nextDay();if(sim.state.phase==='ending')sim.continueEndless();}assert.equal(new Simulation(JSON.parse(sim.save())).state.money,sim.state.money);}assert.ok(sim.state.xp>=980);assert.equal(sim.state.history.length,7);assert.equal(sim.state.endless,true);
});
test('sanitizeOfficeLife deduplicates journal, memories, cases, chats and delegated preserving first-occurrence order',()=>{
 const raw={
  version:2,day:3,phase:'office',
  journal:[
   {id:'j2',day:1,title:'Second first',body:'keep-j2'},
   {id:'j1',day:1,title:'First',body:'keep-j1'},
   {id:'j2',day:2,title:'Duplicate j2',body:'drop-j2'},
   {id:'j3',day:2,title:'Third',body:'keep-j3'},
   {id:'j1',day:3,title:'Duplicate j1',body:'drop-j1'},
  ],
  colleagues:{
   maya:{
    trust:50,rivalry:10,workload:40,mood:70,observedRelation:30,
    memories:[
     {id:'m2',day:1,title:'M2 first',body:'keep-m2'},
     {id:'m1',day:1,title:'M1 first',body:'keep-m1'},
     {id:'m2',day:2,title:'M2 dup',body:'drop-m2'},
    ],
   },
  },
  cases:[
   {id:'d1-alpha',day:1,definition:0,deadline:840,status:'open',choice:'first-choice',callbackDone:false,read:true},
   {id:'d2-beta',day:2,definition:1,deadline:900,status:'resolved',choice:'beta-choice',callbackDone:true,read:true},
   {id:'d1-alpha',day:1,definition:0,deadline:960,status:'missed',choice:'dup-choice',callbackDone:true,read:false},
  ],
  chats:[
   {id:'c3',day:1,minute:540,channel:'#team',speaker:'Maya',body:'keep-c3'},
   {id:'c1',day:1,minute:550,channel:'maya',speaker:'Alex',body:'keep-c1'},
   {id:'c3',day:2,minute:600,channel:'#team',speaker:'Maya',body:'drop-c3'},
   {id:'c2',day:2,minute:610,channel:'#studio',speaker:'Theo',body:'keep-c2'},
  ],
  delegated:[
   {taskId:'t2',day:3,title:'Keep T2',npcId:'maya',due:900,status:'working',quality:0.8},
   {taskId:'t1',day:3,title:'Keep T1',npcId:'theo',due:960,status:'complete',quality:0.9},
   {taskId:'t2',day:3,title:'Drop T2',npcId:'jules',due:1000,status:'complete',quality:0.2},
  ],
 };
 const clean=sanitizeOfficeLife(raw,3,{maya:30,theo:20,jules:20,leon:20},'office');
 assert.deepEqual(clean.journal.map(x=>[x.id,x.body]),[['j2','keep-j2'],['j1','keep-j1'],['j3','keep-j3']]);
 assert.deepEqual(clean.colleagues.maya.memories.map(x=>[x.id,x.body]),[['m2','keep-m2'],['m1','keep-m1']]);
 assert.deepEqual(clean.cases.map(x=>[x.id,x.choice]),[['d1-alpha','first-choice'],['d2-beta','beta-choice']]);
 assert.deepEqual(clean.chats.map(x=>[x.id,x.body]),[['c3','keep-c3'],['c1','keep-c1'],['c2','keep-c2']]);
 assert.deepEqual(clean.delegated.map(x=>[x.taskId,x.title]),[['t2','Keep T2'],['t1','Keep T1']]);
});
process.stdout.write(`\n${count} office-life checks passed.\n`);
