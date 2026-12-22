import {asRecord,flooredInt,oneOf,sanitizeText,tailSlice,uniqueById} from './sanitize.ts';

export type EveningVenue='cafe'|'park'|'bookshop';
export type AmbitionId='craft'|'connection'|'independence';
export type EveningPerson='maya'|'theo'|'jules'|'leon';
export interface EveningAppointment {id:string;day:number;npcId:EveningPerson;chapterId:string;venue:EveningVenue;status:'planned'|'kept'|'missed'|'cancelled';choice:string}
export interface EveningMemory {id:string;day:number;title:string;body:string}
export interface AfterHoursData {
 version:1;day:number;phase:string;area:'home'|'neighborhood';ambition:AmbitionId;fulfillment:number;reserve:number;
 chapters:Record<EveningPerson,number>;lastMet:Record<EveningPerson,number>;appointments:EveningAppointment[];
 memories:EveningMemory[];mementos:string[];claimed:string[];practice:number;visits:Record<EveningVenue,number>;
 kept:number;missed:number;activitiesToday:string[];homeSeen:string[];restfulEvenings:number;followups:{id:string;due:number;title:string;body:string}[];
}
export const EVENING_PEOPLE:EveningPerson[]=['maya','theo','jules','leon'];
export const EVENING_VENUES:EveningVenue[]=['cafe','park','bookshop'];
export function sanitizeAfterHours(value:unknown,day:number,phase:string):AfterHoursData {
 const raw=asRecord(value),v=raw.version===1?raw:{},chapters=asRecord(v.chapters),last=asRecord(v.lastMet),visits=asRecord(v.visits);
 const data:AfterHoursData={version:1,day:flooredInt(v.day,day,0,10000)||day,phase:oneOf(v.phase,['office','home','summary','ending'],phase),area:phase==='home'?oneOf(v.area,['home','neighborhood'],'home'):'home',ambition:oneOf(v.ambition,['craft','connection','independence'],'craft'),fulfillment:flooredInt(v.fulfillment,42,0,100),reserve:flooredInt(v.reserve,0,0,100000),chapters:{maya:0,theo:0,jules:0,leon:0},lastMet:{maya:0,theo:0,jules:0,leon:0},appointments:[],memories:[],mementos:[],claimed:[],practice:flooredInt(v.practice,0,0,100000),visits:{cafe:flooredInt(visits.cafe,0,0,100000),park:flooredInt(visits.park,0,0,100000),bookshop:flooredInt(visits.bookshop,0,0,100000)},kept:flooredInt(v.kept,0,0,100000),missed:flooredInt(v.missed,0,0,100000),activitiesToday:[...new Set(tailSlice(v.activitiesToday,6).map(x=>sanitizeText(x,'',40)))],homeSeen:[...new Set(tailSlice(v.homeSeen,3).filter(x=>['cook','exercise','read'].includes(String(x))).map(String))],restfulEvenings:flooredInt(v.restfulEvenings,0,0,100000),followups:[]};
 for(const id of EVENING_PEOPLE){data.chapters[id]=flooredInt(chapters[id],0,0,3);data.lastMet[id]=flooredInt(last[id],0,0,day);}
 data.appointments=uniqueById(tailSlice(v.appointments,30).map(asRecord).filter(a=>EVENING_PEOPLE.includes(a.npcId as EveningPerson)&&typeof a.chapterId==='string'&&new RegExp(`^${a.npcId}-[0-2]$`).test(a.chapterId)).map(a=>({id:sanitizeText(a.id,'',70),day:flooredInt(a.day,day,0,10000)||day,npcId:a.npcId as EveningPerson,chapterId:sanitizeText(a.chapterId,'',30),venue:oneOf(a.venue,EVENING_VENUES,'cafe'),status:oneOf(a.status,['planned','kept','missed','cancelled'],'cancelled'),choice:sanitizeText(a.choice,'',50)})));
 data.memories=uniqueById(tailSlice(v.memories,40).map(asRecord).map(m=>({id:sanitizeText(m.id,'',80),day:flooredInt(m.day,day,0,10000),title:sanitizeText(m.title,'A small moment',100),body:sanitizeText(m.body,'',600)})));
 const allowed=[...['craft','connection','independence'].flatMap(a=>[0,1,2].map(n=>`${a}-${n}`)),...EVENING_PEOPLE.map(n=>`friend-${n}`)];
 data.mementos=[...new Set(tailSlice(v.mementos,13).filter(x=>allowed.includes(String(x))).map(String))];data.claimed=[...new Set(tailSlice(v.claimed,9).filter(x=>allowed.includes(String(x))&&!String(x).startsWith('friend-')).map(String))];
 data.followups=uniqueById(tailSlice(v.followups,12).map(asRecord).map(f=>({id:sanitizeText(f.id,'',80),due:flooredInt(f.due,day+1,0,10000),title:sanitizeText(f.title,'The next morning',100),body:sanitizeText(f.body,'',600)})));
 // A completed chapter cannot be replayed through an incomplete saved appointment.
 for(const a of data.appointments){const chapter=Number(a.chapterId.split('-').at(-1));if(a.status==='kept')data.chapters[a.npcId]=Math.max(data.chapters[a.npcId],chapter+1);else if(a.status==='planned'&&data.chapters[a.npcId]>chapter)a.status='cancelled';}
 const planned=data.appointments.filter(a=>a.status==='planned');for(const a of planned.slice(0,-1))a.status='cancelled';
 return data;
}
