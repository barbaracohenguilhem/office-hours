import type {Phase,WorkAction} from './simulation.ts';
import type {PressureDifficulty,ProjectScope} from './pressure-contract.ts';
import {asRecord,clamp,finiteNumber,flooredInt,oneOf,sanitizeText,tailSlice,uniqueById} from './sanitize.ts';

export interface PressureStageData {id:string;title:string;action:WorkAction;station:string;quality:number;attempts:number;complete:boolean;waived:boolean}
export interface PressureProjectData {
 id:string;template:number;title:string;client:string;brief:string;stretch:boolean;recovery:boolean;scope:ProjectScope;difficulty:PressureDifficulty;
 acceptedDay:number;deadlineDay:number;deadlineMinute:number;dependencyDay:number;dependencyMinute:number;
 status:'active'|'delivered'|'missed';stages:PressureStageData[];debt:number;setback:'forecast'|'active'|'resolved';setbackChoice:string;
 extended:boolean;escalated:boolean;reward:number;outcome:string;
}
export interface PressureJobData {id:string;projectId:string;stageId:string;npcId:string;day:number;dueDay:number;dueMinute:number;quality:number;status:'working'|'complete'|'interrupted'}
export interface PressureNote {id:string;day:number;title:string;body:string}
export interface PressureHistory {id:string;day:number;title:string;outcome:string;quality:number;reward:number;status:'delivered'|'missed'}
export interface PressureData {
 version:4;day:number;phase:Phase;startsDay:number;difficulty:PressureDifficulty;pendingDifficulty:PressureDifficulty|null;
 fatigue:number;standing:number;nextOfferDay:number;serial:number;projects:PressureProjectData[];jobs:PressureJobData[];journal:PressureNote[];history:PressureHistory[];
 observedTaskIds:string[];homeActivities:string[];recoveryApplied:boolean;dayPeakStress:number;lastMinute:number;lateMinutes:number;
}
export const PRESSURE_DIFFICULTIES:PressureDifficulty[]=['relaxed','standard','demanding'];
export function pressureWorkPenalty(pressure?:PressureData):number {
 if(!pressure||pressure.day<pressure.startsDay)return 0;
 return Math.round(clamp((pressure.fatigue-20)*.002,0,.12)*1000)/1000;
}
export function sanitizePressure(value:unknown,day:number,phase:Phase,minute:number):PressureData {
 const v=asRecord(value),valid=v.version===4;
 const freshStart=day===1&&phase==='office'&&minute<=540?day:Math.min(10000,day+1);
 const data:PressureData={version:4,day:flooredInt(v.day,day,1,10000),phase:oneOf(v.phase,['office','home','summary','ending'],phase),startsDay:flooredInt(v.startsDay,freshStart,1,10000),
  difficulty:oneOf(v.difficulty,PRESSURE_DIFFICULTIES,'demanding'),pendingDifficulty:PRESSURE_DIFFICULTIES.includes(v.pendingDifficulty as PressureDifficulty)?v.pendingDifficulty as PressureDifficulty:null,
  fatigue:finiteNumber(v.fatigue,0,0,100),standing:finiteNumber(v.standing,55,0,100),nextOfferDay:flooredInt(v.nextOfferDay,freshStart,1,10000),serial:flooredInt(v.serial,0,0,1000000),projects:[],jobs:[],journal:[],history:[],
  observedTaskIds:[...new Set(tailSlice(v.observedTaskIds,20).map(x=>sanitizeText(x,'',70)))],homeActivities:[...new Set(tailSlice(v.homeActivities,3).filter(x=>['exercise','read','cook'].includes(String(x))).map(String))],
  recoveryApplied:v.recoveryApplied===true,dayPeakStress:finiteNumber(v.dayPeakStress,0,0,100),lastMinute:finiteNumber(v.lastMinute,minute,540,1440),lateMinutes:finiteNumber(v.lateMinutes,0,0,480)};
 if(!valid)return data;
 data.projects=uniqueById(tailSlice(v.projects,4).map(raw=>{const p=asRecord(raw);return{id:sanitizeText(p.id,'',80),template:flooredInt(p.template,0,0,2),title:sanitizeText(p.title,'Client project',100),client:sanitizeText(p.client,'Client',80),brief:sanitizeText(p.brief,'Complete the agreed deliverables.',450),stretch:p.stretch===true,recovery:p.recovery===true,
  scope:oneOf(p.scope,['lean','full','bold'],'full'),difficulty:oneOf(p.difficulty,PRESSURE_DIFFICULTIES,'demanding'),acceptedDay:flooredInt(p.acceptedDay,day,1,10000),deadlineDay:flooredInt(p.deadlineDay,day+2,1,10000),deadlineMinute:finiteNumber(p.deadlineMinute,900,540,1020),dependencyDay:flooredInt(p.dependencyDay,day+1,1,10000),dependencyMinute:finiteNumber(p.dependencyMinute,630,540,1020),
  status:oneOf(p.status,['active','delivered','missed'],'active'),stages:uniqueById(tailSlice(p.stages,4).map(item=>{const s=asRecord(item),action=oneOf<WorkAction>(s.action,['archive','report','meeting','printer','inbox'],'report');return{id:sanitizeText(s.id,'',30),title:sanitizeText(s.title,'Project stage',100),action,station:action==='report'||action==='inbox'?'desk':action,quality:finiteNumber(s.quality,0,0,1),attempts:flooredInt(s.attempts,0,0,1000),complete:s.complete===true,waived:s.waived===true};})),
  debt:flooredInt(p.debt,0,0,12),setback:oneOf(p.setback,['forecast','active','resolved'],'forecast'),setbackChoice:sanitizeText(p.setbackChoice,'',30),extended:p.extended===true,escalated:p.escalated===true,reward:flooredInt(p.reward,0,0,10000),outcome:sanitizeText(p.outcome,'',500)};})).filter(p=>p.stages.length>=2);
 data.jobs=uniqueById(tailSlice(v.jobs,20).map(raw=>{const j=asRecord(raw);return{id:sanitizeText(j.id,'',100),projectId:sanitizeText(j.projectId,'',80),stageId:sanitizeText(j.stageId,'',30),npcId:oneOf(j.npcId,['maya','theo','jules','leon'],'maya'),day:flooredInt(j.day,day,1,10000),dueDay:flooredInt(j.dueDay,day,1,10000),dueMinute:finiteNumber(j.dueMinute,1020,540,1020),quality:finiteNumber(j.quality,.6,0,1),status:oneOf(j.status,['working','complete','interrupted'],'working')};})).filter(j=>data.projects.some(p=>p.id===j.projectId&&p.stages.some(s=>s.id===j.stageId)));
 data.journal=uniqueById(tailSlice(v.journal,40).map(raw=>{const m=asRecord(raw);return{id:sanitizeText(m.id,'',110),day:flooredInt(m.day,day,1,10000),title:sanitizeText(m.title,'Project update',100),body:sanitizeText(m.body,'',600)};}));
 data.history=uniqueById(tailSlice(v.history,30).map(raw=>{const h=asRecord(raw);return{id:sanitizeText(h.id,'',80),day:flooredInt(h.day,day,1,10000),title:sanitizeText(h.title,'Client project',100),outcome:sanitizeText(h.outcome,'',500),quality:finiteNumber(h.quality,0,0,1),reward:flooredInt(h.reward,0,0,10000),status:oneOf(h.status,['delivered','missed'],'missed')};}));
 return data;
}
