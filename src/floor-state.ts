import {asRecord,clamp,finiteNumber,flooredInt,oneOf,sanitizeText,tailSlice,uniqueById} from './sanitize.ts';

export type FloorPhase='office'|'home'|'summary'|'ending';
export type FloorPerson='maya'|'theo'|'jules'|'leon';
export type FloorScenario='projector'|'printer'|'client-pack'|'archive'|'water'|'coffee';
export type FloorUpgrade='print-care'|'safe-backup'|'utility-kit';
export type FloorStation='desk'|'printer'|'archive'|'meeting'|'water'|'coffee';
export type FloorPuzzle='circuit'|'sequence'|'signal';
export interface FloorAssistant {npcId:FloorPerson;mode:'carry'|'extend';due:number;step:number;station:FloorStation;payment:'budget'|'favor'|'initiative'}
export interface FloorEvent {id:string;day:number;scenario:FloorScenario;started:number;deadline:number;step:0|1|2;attempts:number;helpUsed:boolean;assistant:FloorAssistant|null;seed:number}
export interface FloorNotice {id:string;day:number;minute:number;title:string;body:string}
export interface FloorHistory {id:string;day:number;scenario:FloorScenario;outcome:'resolved'|'missed';attempts:number;quality:number}
export interface FloorData {
 version:1;day:number;phase:FloorPhase;lastMinute:number;nextSpawn:number;spawned:number;serial:number;
 active:FloorEvent|null;seenToday:FloorScenario[];successes:number;misses:number;serviceHealth:number;servicePoints:number;
 upgrades:FloorUpgrade[];notices:FloorNotice[];history:FloorHistory[];
}
export const FLOOR_SCENARIOS:FloorScenario[]=['projector','printer','client-pack','archive','water','coffee'];
export const FLOOR_UPGRADE_IDS:FloorUpgrade[]=['print-care','safe-backup','utility-kit'];
const PEOPLE:FloorPerson[]=['maya','theo','jules','leon'];
const STATIONS:FloorStation[]=['desk','printer','archive','meeting','water','coffee'];
/** A worn office makes concentration harder, but never disables core work. */
export function floorWorkPenalty(floor?:FloorData):number {
 if(!floor||floor.phase!=='office')return 0;
 return Math.round(clamp((75-floor.serviceHealth)*.0008+(floor.active?.step===2?.025:floor.active?.step===1?.018:floor.active?.step===0?.012:0),0,.06)*1000)/1000;
}
export function floorReservedNpc(floor:FloorData|undefined,npcId:string):boolean {return floor?.phase==='office'&&floor.active?.assistant?.npcId===npcId;}
/** Migration starts in the present; an old save never owes historical incident penalties. */
export function sanitizeFloor(value:unknown,day:number,phase:FloorPhase,minute:number):FloorData {
 const raw=asRecord(value),v=raw.version===1?raw:{};
 const d:FloorData={version:1,day:flooredInt(v.day,day,1,day),phase:oneOf(v.phase,['office','home','summary','ending'],phase),lastMinute:finiteNumber(v.lastMinute,minute,540,1440),nextSpawn:finiteNumber(v.nextSpawn,minute<=880?minute+3:1021,540,1440),spawned:flooredInt(v.spawned,0,0,3),serial:flooredInt(v.serial,0,0,1000000),active:null,
  seenToday:[...new Set(tailSlice(v.seenToday,6).filter(x=>FLOOR_SCENARIOS.includes(x as FloorScenario)))] as FloorScenario[],successes:flooredInt(v.successes,0,0,100000),misses:flooredInt(v.misses,0,0,100000),serviceHealth:finiteNumber(v.serviceHealth,92,25,100),servicePoints:flooredInt(v.servicePoints,0,0,100000),
  upgrades:[...new Set(tailSlice(v.upgrades,3).filter(x=>FLOOR_UPGRADE_IDS.includes(x as FloorUpgrade)))] as FloorUpgrade[],notices:[],history:[]};
 d.history=uniqueById(tailSlice(v.history,40).map(asRecord).filter(h=>FLOOR_SCENARIOS.includes(h.scenario as FloorScenario)).map(h=>({id:sanitizeText(h.id,'',90),day:flooredInt(h.day,day,1,day),scenario:h.scenario as FloorScenario,outcome:oneOf(h.outcome,['resolved','missed'],'missed'),attempts:flooredInt(h.attempts,0,0,99),quality:finiteNumber(h.quality,0,0,1)})));
 d.notices=uniqueById(tailSlice(v.notices,36).map(asRecord).map(h=>({id:sanitizeText(h.id,'',100),day:flooredInt(h.day,day,1,day),minute:finiteNumber(h.minute,540,540,1440),title:sanitizeText(h.title,'',100),body:sanitizeText(h.body,'',600)})));
 const a=asRecord(v.active);
 if(sanitizeText(a.id,'',160)&&FLOOR_SCENARIOS.includes(a.scenario as FloorScenario)&&!d.history.some(h=>h.id===a.id)){
  const start=finiteNumber(a.started,minute,540,1015),deadline=finiteNumber(a.deadline,Math.min(1015,start+120),start,1015);
  d.active={id:sanitizeText(a.id,'',90),day:flooredInt(a.day,d.day,1,day),scenario:a.scenario as FloorScenario,started:start,deadline,step:flooredInt(a.step,0,0,2) as 0|1|2,attempts:flooredInt(a.attempts,0,0,99),helpUsed:a.helpUsed===true,assistant:null,seed:flooredInt(a.seed,1,0,2147483647)};
  const helper=asRecord(a.assistant);
  if(PEOPLE.includes(helper.npcId as FloorPerson)&&['carry','extend'].includes(String(helper.mode))){
   d.active.helpUsed=true;d.active.assistant={npcId:helper.npcId as FloorPerson,mode:helper.mode as 'carry'|'extend',due:finiteNumber(helper.due,deadline,540,1015),step:flooredInt(helper.step,d.active.step,0,2),station:oneOf(helper.station,STATIONS,'archive'),payment:oneOf(helper.payment,['budget','favor','initiative'],'budget')};
  }
  if(!d.seenToday.includes(d.active.scenario))d.seenToday.push(d.active.scenario);
  d.spawned=Math.max(d.spawned,1);
 }
 return d;
}
