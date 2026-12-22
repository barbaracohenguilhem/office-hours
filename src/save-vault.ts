import type { GameMode } from './game-modes.ts';
export type SaveMode = GameMode;
export type SlotId=1|2|3|4|5;
export const MAX_SLOTS=5;
export const SLOT_IDS:readonly SlotId[]=[1,2,3,4,5];
export interface SaveCopy {raw:string;at:number}
export interface SaveStatus {ok:boolean;at:number|null;backupOK:boolean;error?:string}
export interface SlotSummary {name:string;day:number;phase:string;money?:number;cash?:number}
export interface SlotMeta {id:SlotId;label:string;occupied:boolean;corrupt:boolean;updatedAt:number|null;summary:SlotSummary|null;backupCount:number}
interface StoredSlotEntry {id:SlotId;label:string;updatedAt:number|null;summary:SlotSummary|null}
interface SlotIndex {version:1;activeSlotId:SlotId;slots:Record<string,StoredSlotEntry>}
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const MAX=1_000_000;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const isSlotId=(v:unknown):v is SlotId=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=MAX_SLOTS;
function cleanLabel(label:string|undefined,id:SlotId):string{
 const trimmed=String(label??'').replace(/[\r\n\t]+/g,' ').trim().slice(0,28);
 return trimmed||`Slot ${id}`;
}
function summarize(value:Record<string,unknown>,mode:SaveMode):SlotSummary{
 const base:SlotSummary={name:String(value.name).slice(0,48),day:Math.floor(Number(value.day)),phase:String(value.phase)};
 if(mode==='office'&&typeof value.money==='number'&&Number.isFinite(value.money))base.money=value.money;
 if(mode==='studio'&&typeof value.cash==='number'&&Number.isFinite(value.cash))base.cash=value.cash;
 return base;
}
function isQuotaError(error:unknown):boolean{
 if(!error)return false;
 if(typeof DOMException!=='undefined'&&error instanceof DOMException&&(error.name==='QuotaExceededError'||error.code===22||error.code===1014))return true;
 if(error instanceof Error&&(error.name==='QuotaExceededError'||/quota/i.test(error.message)))return true;
 return false;
}
export function validGame(value:unknown,mode:SaveMode):value is Record<string,unknown>{
 if(!object(value)||value.version!==1||typeof value.day!=='number'||!Number.isInteger(value.day)||value.day<1||value.day>10000||typeof value.name!=='string')return false;
 if(mode==='office')return ['office','home','summary','ending'].includes(String(value.phase))&&Array.isArray(value.tasks)&&typeof value.money==='number'&&Number.isFinite(value.money);
 return ['playing','review','won','closed'].includes(String(value.phase))&&Array.isArray(value.workers)&&Array.isArray(value.furniture)&&Array.isArray(value.projects)&&typeof value.cash==='number'&&Number.isFinite(value.cash);
}
export function parseGame(raw:string,mode:SaveMode):Record<string,unknown>{
 if(!raw||raw.length>MAX||new TextEncoder().encode(raw).byteLength>MAX)throw new Error('This save is empty or larger than 1 MB.');
 let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('This is not valid save JSON. Your current story has not changed.');}
 if(object(value)&&value.format==='office-hours-save'){
  if(value.version!==1)throw new Error('This export version is not supported.');
  if(value.mode!==mode)throw new Error(`This file belongs to ${value.mode==='studio'?'Independent studio':'office life'}. Open that mode to import it.`);
  value=value.state;
 }
 if(!validGame(value,mode))throw new Error('This is not a supported save for this mode. Your current story has not changed.');
 return value;
}
export function exportGame(raw:string,mode:SaveMode,at=Date.now()):string{
 return JSON.stringify({format:'office-hours-save',version:1,mode,savedAt:new Date(at).toISOString(),state:parseGame(raw,mode)},null,2);
}
function signature(raw:string){let hash=2166136261;for(let i=0;i<raw.length;i++)hash=Math.imul(hash^raw.charCodeAt(i),16777619);return (hash>>>0).toString(16);}
export class SaveVault {
 private status:SaveStatus={ok:false,at:null,backupOK:true};
 private statusSlotId:SlotId=1;
 private fallbackActiveSlotId:SlotId=1;
 readonly mode:SaveMode;
 private store:()=>Store;
 private clock:()=>number;
 constructor(mode:SaveMode,store:()=>Store=()=>localStorage,clock=()=>Date.now()){this.mode=mode;this.store=store;this.clock=clock;}
 get baseKey(){return this.mode==='office'?'office-hours-save-v1':'office-hours-independent-v1';}
 get indexKey(){return `${this.baseKey}-slots`;}
 slotKey(slotId:SlotId=this.activeSlotId):string{return slotId===1?this.baseKey:`${this.baseKey}-slot-${slotId}`;}
 get key(){return this.slotKey(this.activeSlotId);}
 get activeSlotId():SlotId{return this.loadIndex().activeSlotId;}
 private valid(raw:string|null):raw is string{if(!raw)return false;try{parseGame(raw,this.mode);return true;}catch{return false;}}
 private readMetaTimestamp(store:Store,slotId:SlotId,raw:string|null):number|null{
  if(!raw)return null;
  try{
   const meta=JSON.parse(store.getItem(this.slotKey(slotId)+'-meta')||'null');
   return meta?.signature===signature(raw)&&typeof meta.at==='number'&&Number.isFinite(meta.at)?meta.at:null;
  }catch{return null;}
 }
 private defaultIndex():SlotIndex{
  const slots:Record<string,StoredSlotEntry>={};
  for(const id of SLOT_IDS)slots[String(id)]={id,label:`Slot ${id}`,updatedAt:null,summary:null};
  return {version:1,activeSlotId:this.fallbackActiveSlotId,slots};
 }
 private loadIndex(persistIfMissing=true):SlotIndex{
  try{
   const store=this.store();
   const rawIndex=store.getItem(this.indexKey);
   if(rawIndex){
    const parsed:unknown=JSON.parse(rawIndex);
    if(object(parsed)&&parsed.version===1&&isSlotId(parsed.activeSlotId)&&object(parsed.slots)){
     const slots:Record<string,StoredSlotEntry>={};
     for(const id of SLOT_IDS){
      const entry=parsed.slots[String(id)];
      if(object(entry)){
       const s=object(entry.summary)&&typeof entry.summary.name==='string'&&typeof entry.summary.day==='number'&&typeof entry.summary.phase==='string'
        ?{name:entry.summary.name,day:entry.summary.day,phase:entry.summary.phase,...(typeof entry.summary.money==='number'?{money:entry.summary.money}:{}),...(typeof entry.summary.cash==='number'?{cash:entry.summary.cash}:{})}
        :null;
       slots[String(id)]={id,label:cleanLabel(typeof entry.label==='string'?entry.label:undefined,id),updatedAt:typeof entry.updatedAt==='number'&&Number.isFinite(entry.updatedAt)?entry.updatedAt:null,summary:s};
      }else{
       slots[String(id)]={id,label:`Slot ${id}`,updatedAt:null,summary:null};
      }
     }
     this.fallbackActiveSlotId=parsed.activeSlotId;
     return {version:1,activeSlotId:parsed.activeSlotId,slots};
    }
   }
   // Migrate legacy single-key save (and any existing slot keys) into Slot 1 without deleting legacy data.
   const index=this.defaultIndex();
   index.activeSlotId=1;
   let foundAny=false;
   for(const id of SLOT_IDS){
    const key=this.slotKey(id);
    const raw=store.getItem(key);
    if(raw!==null||store.getItem(key+'-backups')!==null)foundAny=true;
    if(this.valid(raw)){
     index.slots[String(id)]={id,label:`Slot ${id}`,updatedAt:this.readMetaTimestamp(store,id,raw),summary:summarize(parseGame(raw,this.mode),this.mode)};
    }
   }
   this.fallbackActiveSlotId=1;
   if(persistIfMissing&&foundAny){
    try{store.setItem(this.indexKey,JSON.stringify(index));}catch{/* Keep legacy keys intact even if index write fails. */}
   }
   return index;
  }catch{
   return this.defaultIndex();
  }
 }
 private saveIndex(store:Store,index:SlotIndex):boolean{
  try{store.setItem(this.indexKey,JSON.stringify(index));this.fallbackActiveSlotId=index.activeSlotId;return true;}
  catch{
   if(this.trimInactiveBackups(store,index.activeSlotId)){
    try{store.setItem(this.indexKey,JSON.stringify(index));this.fallbackActiveSlotId=index.activeSlotId;return true;}catch{return false;}
   }
   return false;
  }
 }
 private readRawBackups(store:Store,slotId:SlotId):SaveCopy[]{
  try{
   const value:unknown=JSON.parse(store.getItem(this.slotKey(slotId)+'-backups')||'[]');
   return Array.isArray(value)?value.filter((v):v is SaveCopy=>object(v)&&typeof v.raw==='string'&&this.valid(v.raw)&&typeof v.at==='number'&&Number.isFinite(v.at)&&v.at>0).slice(0,3):[];
  }catch{return [];}
 }
 private trimInactiveBackups(store:Store,activeId:SlotId):boolean{
  // Trim the oldest rolling backup from inactive slots first.
  let candidate:{id:SlotId;copies:SaveCopy[];oldestAt:number}|null=null;
  for(const id of SLOT_IDS){
   if(id===activeId)continue;
   const copies=this.readRawBackups(store,id);
   if(!copies.length)continue;
   const oldestAt=copies[copies.length-1].at;
   if(!candidate||oldestAt<candidate.oldestAt)candidate={id,copies,oldestAt};
  }
  if(!candidate)return false;
  const next=candidate.copies.slice(0,-1);
  try{
   if(next.length)store.setItem(this.slotKey(candidate.id)+'-backups',JSON.stringify(next));
   else store.removeItem(this.slotKey(candidate.id)+'-backups');
   return true;
  }catch{
   try{store.removeItem(this.slotKey(candidate.id)+'-backups');return true;}catch{return false;}
  }
 }
 private trimActiveBackup(store:Store,activeId:SlotId):boolean{
  const copies=this.readRawBackups(store,activeId);
  if(!copies.length)return false;
  const next=copies.slice(0,-1);
  try{
   if(next.length)store.setItem(this.slotKey(activeId)+'-backups',JSON.stringify(next));
   else store.removeItem(this.slotKey(activeId)+'-backups');
   return true;
  }catch{
   try{store.removeItem(this.slotKey(activeId)+'-backups');return true;}catch{return false;}
  }
 }
 read(slotId?:SlotId):string|null{
  try{
   const id=slotId??this.activeSlotId;
   const raw=this.store().getItem(this.slotKey(id));
   return this.valid(raw)?raw:null;
  }catch{return null;}
 }
 hasPrimary(slotId?:SlotId):boolean{
  try{
   const id=slotId??this.activeSlotId;
   return this.store().getItem(this.slotKey(id))!==null;
  }catch{return false;}
 }
 backups(slotId?:SlotId):SaveCopy[]{
  try{
   const id=slotId??this.activeSlotId;
   return this.readRawBackups(this.store(),id);
  }catch{return [];}
 }
 info(slotId?:SlotId):SaveStatus{
  const id=slotId??this.activeSlotId;
  if(id===this.statusSlotId&&(this.status.at!==null||this.status.error))return {...this.status};
  try{
   const store=this.store(),raw=this.read(id);
   return {ok:!!raw,at:this.readMetaTimestamp(store,id,raw),backupOK:true};
  }catch{return {ok:false,at:null,backupOK:true};}
 }
 listSlots():SlotMeta[]{
  const index=this.loadIndex();
  let store:Store|null=null;
  try{store=this.store();}catch{store=null;}
  return SLOT_IDS.map(id=>{
   const entry=index.slots[String(id)]??{id,label:`Slot ${id}`,updatedAt:null,summary:null};
   let raw:string|null=null,hasRaw=false,backupCount=0,updatedAt:number|null=entry.updatedAt;
   if(store){
    try{
     const stored=store.getItem(this.slotKey(id));
     hasRaw=stored!==null;
     if(this.valid(stored)){
      raw=stored;
      updatedAt=this.readMetaTimestamp(store,id,raw)??entry.updatedAt;
     }
     backupCount=this.readRawBackups(store,id).length;
    }catch{/* ignore */}
   }
   const summary=raw?summarize(parseGame(raw,this.mode),this.mode):null;
   return {id,label:entry.label,occupied:!!raw,corrupt:hasRaw&&!raw,updatedAt:raw?updatedAt:null,summary,backupCount};
  });
 }
 getSlot(slotId?:SlotId):SlotMeta{
  const id=slotId??this.activeSlotId;
  return this.listSlots().find(s=>s.id===id)!;
 }
 findEmptySlot():SlotId|null{
  const empty=this.listSlots().find(s=>!s.occupied&&!s.corrupt);
  return empty?empty.id:null;
 }
 occupiedCount():number{
  return this.listSlots().filter(s=>s.occupied).length;
 }
 selectSlot(slotId:SlotId):boolean{
  if(!isSlotId(slotId))return false;
  try{
   const store=this.store();
   const index=this.loadIndex(false);
   index.activeSlotId=slotId;
   this.fallbackActiveSlotId=slotId;
   this.status={ok:false,at:null,backupOK:true};
   this.statusSlotId=slotId;
   return this.saveIndex(store,index);
  }catch{
   this.fallbackActiveSlotId=slotId;
   this.status={ok:false,at:null,backupOK:true};
   this.statusSlotId=slotId;
   return false;
  }
 }
 renameSlot(slotId:SlotId,label:string):{ok:boolean;label:string;error?:string}{
  if(!isSlotId(slotId))return {ok:false,label:`Slot 1`,error:'Invalid save slot.'};
  const nextLabel=cleanLabel(label,slotId);
  try{
   const store=this.store(),index=this.loadIndex(false);
   index.slots[String(slotId)]={...index.slots[String(slotId)],id:slotId,label:nextLabel};
   const saved=this.saveIndex(store,index);
   return saved?{ok:true,label:nextLabel}:{ok:false,label:nextLabel,error:'Could not save slot name. Free browser storage and try again.'};
  }catch{return {ok:false,label:nextLabel,error:'Browser storage is unavailable.'};}
 }
 duplicateSlot(sourceId:SlotId,targetId?:SlotId,label?:string):{ok:boolean;slotId?:SlotId;error?:string}{
  const raw=this.read(sourceId);
  if(!raw)return {ok:false,error:'There is no readable save in that slot to duplicate.'};
  const dest=targetId??this.findEmptySlot();
  if(!dest)return {ok:false,error:'All 5 save slots are full. Delete or overwrite a slot first.'};
  const sourceMeta=this.getSlot(sourceId);
  const copyLabel=cleanLabel(label??`${sourceMeta.label.replace(/\s+copy$/i,'').slice(0,22)} copy`,dest);
  const res=this.write(raw,{slotId:dest,label:copyLabel,protect:this.hasPrimary(dest)});
  if(!res.ok)return {ok:false,error:res.error??'Could not duplicate slot.'};
  return {ok:true,slotId:dest};
 }
 deleteSlot(slotId:SlotId):{ok:boolean;nextActiveSlotId:SlotId;error?:string}{
  if(!isSlotId(slotId))return {ok:false,nextActiveSlotId:this.activeSlotId,error:'Invalid save slot.'};
  try{
   const store=this.store(),index=this.loadIndex(false),key=this.slotKey(slotId);
   store.removeItem(key);
   store.removeItem(key+'-meta');
   store.removeItem(key+'-backups');
   index.slots[String(slotId)]={id:slotId,label:`Slot ${slotId}`,updatedAt:null,summary:null};
   let nextActive=index.activeSlotId;
   if(index.activeSlotId===slotId){
    const fallback=SLOT_IDS.find(id=>id!==slotId&&this.valid(store.getItem(this.slotKey(id))))??1;
    nextActive=fallback;
    index.activeSlotId=nextActive;
   }
   this.fallbackActiveSlotId=nextActive;
   if(slotId===this.statusSlotId||nextActive!==this.statusSlotId){
    this.status={ok:false,at:null,backupOK:true};
    this.statusSlotId=nextActive;
   }
   this.saveIndex(store,index);
   return {ok:true,nextActiveSlotId:nextActive};
  }catch{return {ok:false,nextActiveSlotId:this.activeSlotId,error:'Could not delete this save slot.'};}
 }
 write(raw:string,options:{protect?:boolean;checkpoint?:boolean;slotId?:SlotId;label?:string}={}):SaveStatus{
  const slotId=options.slotId??this.activeSlotId;
  const at=this.clock(),lastAt=this.info(slotId).at;let backupOK=true;
  try{
   const parsed=parseGame(raw,this.mode);
   raw=JSON.stringify(parsed);
   const store=this.store(),key=this.slotKey(slotId),previous=this.read(slotId),copies=this.backups(slotId);
   if(previous&&previous!==raw&&(options.protect||options.checkpoint||!copies.length||at-copies[0].at>=60_000)){
    const priorAt=this.info(slotId).at??at;
    const next=[{raw:previous,at:priorAt},...copies.filter(c=>c.raw!==previous)].slice(0,3);
    const payload=JSON.stringify(next);
    let wroteBackup=false;
    try{store.setItem(key+'-backups',payload);wroteBackup=true;}
    catch{
     while(!wroteBackup&&this.trimInactiveBackups(store,slotId)){
      backupOK=false;
      try{store.setItem(key+'-backups',payload);wroteBackup=true;}catch{/* keep trimming */}
     }
    }
    if(!wroteBackup){
     backupOK=false;
     if(options.protect)throw new Error('Could not protect the current story. Export it before replacing it, or free browser storage.');
    }
   }
   let wrotePrimary=false;
   try{store.setItem(key,raw);wrotePrimary=true;}
   catch(err){
    while(!wrotePrimary&&this.trimInactiveBackups(store,slotId)){
     backupOK=false;
     try{store.setItem(key,raw);wrotePrimary=true;}catch{/* keep trimming */}
    }
    if(!wrotePrimary&&!options.protect){
     while(!wrotePrimary&&this.trimActiveBackup(store,slotId)){
      backupOK=false;
      try{store.setItem(key,raw);wrotePrimary=true;}catch{/* keep trimming */}
     }
    }
    if(!wrotePrimary){
     if(isQuotaError(err))throw new Error('Browser storage is full. Export your story or delete an unused slot to free space.');
     throw err;
    }
   }
   try{store.setItem(key+'-meta',JSON.stringify({at,signature:signature(raw)}));}catch{ /* The primary write succeeded, but next session may have no timestamp. */ }
   const index=this.loadIndex(false);
   const prevEntry=index.slots[String(slotId)]??{id:slotId,label:`Slot ${slotId}`,updatedAt:null,summary:null};
   index.slots[String(slotId)]={id:slotId,label:options.label!==undefined?cleanLabel(options.label,slotId):prevEntry.label,updatedAt:at,summary:summarize(parsed,this.mode)};
   this.saveIndex(store,index);
   const result:SaveStatus={ok:true,at,backupOK};
   if(slotId===this.activeSlotId){this.status=result;this.statusSlotId=slotId;}
   return result;
  }catch(error){
   const message=error instanceof Error?error.message:'Browser saving is unavailable. Export your story before closing this tab.';
   const result:SaveStatus={ok:false,at:lastAt,backupOK,error:message};
   if(slotId===this.activeSlotId){this.status=result;this.statusSlotId=slotId;}
   return result;
  }
 }
 clear(slotId?:SlotId){
  const id=slotId??this.activeSlotId;
  try{
   const store=this.store(),key=this.slotKey(id);
   store.removeItem(key);store.removeItem(key+'-meta');
   const index=this.loadIndex(false);
   index.slots[String(id)]={...index.slots[String(id)],id,updatedAt:null,summary:null};
   this.saveIndex(store,index);
   if(id===this.statusSlotId)this.status={ok:false,at:null,backupOK:true};
  }catch{if(id===this.statusSlotId)this.status.ok=false;}
 }
}
export const officeVault=new SaveVault('office');
export const studioVault=new SaveVault('studio');
export function lastSaved(status:SaveStatus):string{
 if(!status.ok)return status.at?`Save failed · last saved ${new Date(status.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}`:'Not saved on this device · export to keep your story';
 return status.at?`Last saved ${new Date(status.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}${status.backupOK?'':' · backup unavailable'}`:'Existing save · time unknown';
}
