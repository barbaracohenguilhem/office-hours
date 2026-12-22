import type { Department, DeskStyle, OfficePolicy, RoomLayout, RoomPalette } from './office-contract';
import { CASE_DEFINITIONS } from './office-cases.ts';
import { asRecord, clamp, finiteNumber, oneOf, sanitizeText, tailSlice } from './sanitize.ts';

export interface LifeCase { id:string; day:number; definition:number; deadline:number; status:'open'|'resolved'|'missed'; choice:string; callbackDone:boolean; read:boolean }
export interface LifeMemory { id:string; day:number; title:string; body:string }
export interface LifeChat { id:string; day:number; minute:number; channel:string; speaker:string; body:string }
export interface LifeColleague { trust:number; rivalry:number; workload:number; mood:number; observedRelation:number; memories:LifeMemory[] }
export interface LifeDelegation { taskId:string; day:number; title:string; npcId:string; due:number; status:'working'|'complete'; quality:number }
export interface OfficeLifeData {
  version:2; day:number; phase:string; department:Department;
  policy:OfficePolicy; morale:number; confidence:number; budget:number;
  room:{layout:RoomLayout;palette:RoomPalette;desk:DeskStyle};
  storyIncome:number; focusScheduled:boolean; focusRemaining:number; negotiated:boolean; eveningMinutes:number;
  carryingPacket:boolean; packetDelivered:boolean; chatsToday:string[]; dialogueSeen:string[]; routineEvents:string[];
  colleagues:Record<string,LifeColleague>; bonds:Record<string,number>; cases:LifeCase[]; journal:LifeMemory[];
  chats:LifeChat[]; delegated:LifeDelegation[]; welcomeRead:boolean;
}
const IDS=['maya','theo','jules','leon'];
function memories(v:unknown):LifeMemory[]{return tailSlice(v,40).map(asRecord).filter(x=>typeof x.id==='string').map(x=>({id:sanitizeText(x.id,'',90),day:Math.floor(finiteNumber(x.day,1,1,10000)),title:sanitizeText(x.title,'Office note',100),body:sanitizeText(x.body,'',700)})).filter((x,i,a)=>a.findIndex(y=>y.id===x.id)===i);}

/** Save only bounded, plain and recognized extension data; old saves get a fresh office. */
export function sanitizeOfficeLife(value:unknown,day:number,relations:Record<string,number>,phase='office'):OfficeLifeData {
  const raw=asRecord(value), valid=raw.version===2;
  const d=valid?raw:{};
  const cols=asRecord(d.colleagues), room=asRecord(d.room);
  const data:OfficeLifeData={
    version:2,day:Math.floor(finiteNumber(d.day,day,1,day)),phase:oneOf(d.phase,['office','home','summary','ending'],phase as 'office'),
    department:oneOf(d.department,['studio','operations','terrace'],'studio'),
    policy:oneOf(d.policy,['balanced','craft','growth'],'balanced'),morale:finiteNumber(d.morale,65,0,100),confidence:finiteNumber(d.confidence,60,0,100),budget:Math.floor(finiteNumber(d.budget,120,0,2000)),
    room:{layout:oneOf(room.layout,['classic','window','social'],'classic'),palette:oneOf(room.palette,['sage','clay','ink'],'sage'),desk:oneOf(room.desk,['minimal','creative','focused'],'minimal')},
    storyIncome:Math.floor(finiteNumber(d.storyIncome,0,0,500)),focusScheduled:d.focusScheduled===true,focusRemaining:Math.floor(finiteNumber(d.focusRemaining,0,0,2)),negotiated:d.negotiated===true,
    eveningMinutes:Math.floor(finiteNumber(d.eveningMinutes,0,0,180)),
    carryingPacket:d.carryingPacket===true,packetDelivered:d.packetDelivered===true,
    chatsToday:tailSlice(d.chatsToday,4).filter((x):x is string=>IDS.includes(String(x))),
    dialogueSeen:tailSlice(d.dialogueSeen,5).filter((x):x is string=>[...IDS,'boss'].includes(String(x))),
    routineEvents:tailSlice(d.routineEvents,8).filter((x):x is string=>['planning','lunch','review','handover'].includes(String(x))),
    colleagues:{},bonds:{},cases:[],journal:memories(d.journal),chats:[],delegated:[],welcomeRead:d.welcomeRead===true,
  };
  const bonds=asRecord(d.bonds);
  for(const pair of ['maya-theo','maya-jules','maya-leon','theo-jules','theo-leon','jules-leon'])data.bonds[pair]=finiteNumber(bonds[pair],pair==='maya-theo'?42:55,0,100);
  for(const id of IDS){const c=asRecord(cols[id]),relation=relations[id]??20;data.colleagues[id]={trust:finiteNumber(c.trust,clamp(10+relation*.5),0,100),rivalry:finiteNumber(c.rivalry,id==='leon'?18:8,0,100),workload:finiteNumber(c.workload,id==='maya'?55:35,0,100),mood:finiteNumber(c.mood,65,0,100),observedRelation:finiteNumber(c.observedRelation,relation,0,100),memories:memories(c.memories).slice(-8)};}
  data.cases=tailSlice(d.cases,30).map(asRecord).filter(c=>typeof c.id==='string'&&/^d\d+-[a-z-]+$/.test(c.id)&&typeof c.day==='number'&&c.day<=day&&c.day>=1&&Number.isInteger(c.definition)&&Number(c.definition)>=0&&Number(c.definition)<CASE_DEFINITIONS.length).map(c=>({id:sanitizeText(c.id,'',100),day:Math.floor(finiteNumber(c.day,day,1,day)),definition:Number(c.definition),deadline:finiteNumber(c.deadline,840,540,1015),status:oneOf(c.status,['open','resolved','missed'],'open'),choice:sanitizeText(c.choice,'',45),callbackDone:c.callbackDone===true,read:c.read===true})).filter((c,i,a)=>a.findIndex(x=>x.id===c.id)===i);
  data.chats=tailSlice(d.chats,90).map(asRecord).filter(c=>typeof c.id==='string').map(c=>({id:sanitizeText(c.id,'',100),day:Math.floor(finiteNumber(c.day,day,1,day)),minute:finiteNumber(c.minute,540,540,1440),channel:oneOf(c.channel,['#studio','#operations','#team','#decisions',...IDS],'#team'),speaker:sanitizeText(c.speaker,'Office',40),body:sanitizeText(c.body,'',800)})).filter((c,i,a)=>a.findIndex(x=>x.id===c.id)===i);
  data.delegated=tailSlice(d.delegated,12).map(asRecord).filter(c=>typeof c.taskId==='string'&&IDS.includes(String(c.npcId))&&c.day===day).map(c=>({taskId:sanitizeText(c.taskId,'',70),day, title:sanitizeText(c.title,'Delegated assignment',100),npcId:String(c.npcId),due:finiteNumber(c.due,1020,540,1020),status:oneOf(c.status,['working','complete'],'working'),quality:finiteNumber(c.quality,.65,0,1)})).filter((c,i,a)=>a.findIndex(x=>x.taskId===c.taskId)===i);
  return data;
}
