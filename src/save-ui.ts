import {SaveVault,MAX_SLOTS,parseGame,exportGame,lastSaved,type SlotId,type SlotMeta} from './save-vault';
import './save-ui.css';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const fmtMoney=(v:number)=>`${v<0?'−':''}$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;
const fmtTime=(at:number|null)=>at?new Date(at).toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'Time unknown';

export interface SaveUICallbacks {
 onSwitchSlot?:(slotId:SlotId,raw:string|null)=>void;
 onDeleteActive?:(nextSlotId:SlotId,nextRaw:string|null)=>void;
 onSlotsChanged?:()=>void;
}

/** Validates and previews first; only an explicit second click can replace local progress. */
export function mountSaveUI(
 host:HTMLElement,
 vault:SaveVault,
 current:()=>string|null,
 normalize:(value:unknown)=>string,
 onRestore:(raw:string)=>void,
 callbacks:SaveUICallbacks={}
):()=>void{
 let disposed=false,url:string|null=null,pending:string|null=null,pendingFromBackup=false;
 let editingSlot:SlotId|null=null;
 let confirmingDelete:SlotId|null=null;
 let confirmingLoad:SlotId|null=null;
 let statusNotice='';
 host.classList.add('save-manager');

 const saveLiveBeforeChange=():boolean=>{
  const live=current();
  if(!live)return true;
  const safety=vault.write(live,{checkpoint:true});
  if(!safety.ok){
   statusNotice=safety.error??'Could not save your current story. Export it before switching.';
   return false;
  }
  return true;
 };

 const slotMetaText=(slot:SlotMeta):string=>{
  if(slot.corrupt)return 'Unreadable save · check recovery copies below';
  if(!slot.occupied||!slot.summary)return 'Empty slot';
  const amount=vault.mode==='office'
   ?(typeof slot.summary.money==='number'?` · ${fmtMoney(slot.summary.money)}`:'')
   :(typeof slot.summary.cash==='number'?` · ${fmtMoney(slot.summary.cash)}`:'');
  return `${slot.summary.name} · Day ${slot.summary.day} · ${slot.summary.phase}${amount} · ${fmtTime(slot.updatedAt)}`;
 };

 const render=()=>{
  if(disposed)return;
  const slots=vault.listSlots();
  const activeId=vault.activeSlotId;
  const activeSlot=slots.find(s=>s.id===activeId)!;
  const occupiedCount=slots.filter(s=>s.occupied).length;
  const emptySlot=vault.findEmptySlot();
  const copies=vault.backups(activeId);
  const modeNoun=vault.mode==='studio'?'studio':'story';

  host.innerHTML=`
   <p class="save-status" role="status">${esc(activeSlot.label)} (Active) · ${esc(lastSaved(vault.info(activeId)))}</p>
   <p>Your ${modeNoun} stays in this browser. Keep up to ${MAX_SLOTS} named slots per mode, or download a JSON export to carry it outside this device.</p>
   ${vault.hasPrimary(activeId)&&!vault.read(activeId)?`<p class="save-warning">The save in ${esc(activeSlot.label)} could not be read. Do not start over before checking the backups below.</p>`:''}
   <section aria-label="Save slots">
    <h3>Save slots (${occupiedCount}/${MAX_SLOTS})</h3>
    <p id="save-slot-message" role="status" aria-live="polite" class="save-inline-msg">${esc(statusNotice)}</p>
    <div class="save-slots-list" id="save-slots-list">
     ${slots.map(slot=>{
      const isActive=slot.id===activeId;
      const isEditing=editingSlot===slot.id;
      const isDeleting=confirmingDelete===slot.id;
      const isLoading=confirmingLoad===slot.id;
      return `<article class="save-slot-card ${isActive?'is-active':''} ${!slot.occupied&&!slot.corrupt?'is-empty':''}" data-slot-card="${slot.id}">
       <div class="save-slot-head">
        <div class="save-slot-title">
         <span class="save-slot-badge">SLOT ${slot.id}</span>
         ${isActive?'<span class="save-slot-pill">ACTIVE</span>':''}
         <strong>${esc(slot.label)}</strong>
        </div>
        <small class="save-slot-meta">${esc(slotMetaText(slot))}</small>
       </div>
       ${isEditing?`
        <div class="save-slot-inline-form">
         <label class="sr-only" for="rename-input-${slot.id}">Slot ${slot.id} label</label>
         <input id="rename-input-${slot.id}" type="text" maxlength="28" value="${esc(slot.label)}" autocomplete="off" spellcheck="false" />
         <button type="button" class="is-primary" data-rename-save="${slot.id}">Save name</button>
         <button type="button" data-rename-cancel="${slot.id}">Cancel</button>
        </div>
       `:isLoading?`
        <div class="save-slot-confirm">
         <p>Load <strong>${esc(slot.label)}</strong>? Your current ${modeNoun} will be saved first.</p>
         <div class="save-slot-actions">
          <button type="button" class="is-primary" data-load-confirm="${slot.id}">Confirm load</button>
          <button type="button" data-load-cancel="${slot.id}">Cancel</button>
         </div>
        </div>
       `:isDeleting?`
        <div class="save-slot-confirm is-danger">
         <p>Delete <strong>${esc(slot.label)}</strong>? This removes the slot and its ${slot.backupCount} local backup${slot.backupCount===1?'':'s'}.</p>
         <div class="save-slot-actions">
          <button type="button" class="is-danger" data-delete-confirm="${slot.id}">Confirm delete</button>
          <button type="button" data-delete-cancel="${slot.id}">Cancel</button>
         </div>
        </div>
       `:`
        <div class="save-slot-actions">
         ${slot.occupied&&!isActive?`<button type="button" class="is-primary" data-slot-load="${slot.id}">Load</button>`:''}
         ${!slot.occupied&&!slot.corrupt&&callbacks.onSwitchSlot?`<button type="button" data-slot-start="${slot.id}">Start new here</button>`:''}
         <button type="button" data-slot-rename="${slot.id}">Rename</button>
         ${slot.occupied?`<button type="button" data-slot-duplicate="${slot.id}" ${emptySlot===null?'disabled title="All 5 slots are full"':''}>Duplicate</button>`:''}
         ${slot.occupied||slot.corrupt?`<button type="button" class="is-danger-subtle" data-slot-delete="${slot.id}">Delete</button>`:''}
        </div>
       `}
      </article>`;
     }).join('')}
    </div>
   </section>
   <section>
    <h3>Take your ${modeNoun} with you</h3>
    <label for="save-export-slot">Slot to export</label>
    <select id="save-export-slot">
     ${slots.map(s=>`<option value="${s.id}" ${s.id===activeId?'selected':''} ${!s.occupied&&!(s.id===activeId&&current())?'disabled':''}>Slot ${s.id}: ${esc(s.label)}${s.occupied&&s.summary?` (${esc(s.summary.name)} · Day ${s.summary.day})`:s.id===activeId&&current()?' (Current session)':' (Empty)'}</option>`).join('')}
    </select>
    <button type="button" id="save-export">Prepare export</button>
    <a id="save-download" hidden>Download save file</a>
    <details><summary>Copy or paste save JSON</summary><label for="save-transfer">Save JSON</label><textarea id="save-transfer" spellcheck="false" rows="6" placeholder="Paste an exported save here"></textarea></details>
   </section>
   <section>
    <h3>Bring a ${modeNoun} back</h3>
    <label for="save-file">Choose a JSON save file</label>
    <input id="save-file" type="file" accept=".json,application/json">
    <button type="button" id="save-import">Review pasted JSON</button>
    <p id="save-message" role="status" aria-live="polite"></p>
    <div id="save-preview" hidden>
     <p id="save-preview-text"></p>
     <label for="save-import-target">Destination slot</label>
     <select id="save-import-target">
      ${slots.map(s=>`<option value="${s.id}">Slot ${s.id}: ${esc(s.label)} — ${s.occupied&&s.summary?`${esc(s.summary.name)} · Day ${s.summary.day} (Replaces slot)`:s.corrupt?'Unreadable (Replaces slot)':'Empty slot'}</option>`).join('')}
     </select>
     <div class="save-slot-actions">
      <button type="button" id="save-confirm">Import into slot</button>
      <button type="button" id="save-cancel">Cancel</button>
     </div>
    </div>
   </section>
   <section>
    <h3>Recover an earlier save (${esc(activeSlot.label)})</h3>
    <p>Up to three spaced checkpoints for ${esc(activeSlot.label)}, plus protected copies before import or recovery. Restoring rolls back later choices.</p>
    <div id="save-backups">
     ${copies.length?copies.map((c,i)=>{const value=parseGame(c.raw,vault.mode);return `<button type="button" data-backup="${i}">Review backup: ${esc(value.name)} · Day ${value.day} · ${esc(new Date(c.at).toLocaleString())}</button>`;}).join(''):'<p>No recovery copy yet for this slot. One is made as your story changes; keep an export too.</p>'}
    </div>
   </section>
  `;

  const $=<T extends HTMLElement=HTMLElement>(q:string)=>host.querySelector<T>(q)!;
  const message=(text:string)=>{$('#save-message').textContent=text;};

  // Slot card interactions
  host.querySelectorAll<HTMLButtonElement>('[data-slot-load]').forEach(b=>b.onclick=()=>{
   editingSlot=null;confirmingDelete=null;confirmingLoad=Number(b.dataset.slotLoad) as SlotId;statusNotice='';render();
   host.querySelector<HTMLButtonElement>(`[data-load-confirm="${confirmingLoad}"]`)?.focus();
  });
  host.querySelectorAll<HTMLButtonElement>('[data-load-cancel]').forEach(b=>b.onclick=()=>{confirmingLoad=null;render();});
  host.querySelectorAll<HTMLButtonElement>('[data-load-confirm]').forEach(b=>b.onclick=()=>{
   const id=Number(b.dataset.loadConfirm) as SlotId;
   if(!saveLiveBeforeChange()){confirmingLoad=null;render();return;}
   const targetRaw=vault.read(id);
   if(!targetRaw){statusNotice=`Slot ${id} could not be read.`;confirmingLoad=null;render();return;}
   vault.selectSlot(id);
   confirmingLoad=null;
   if(callbacks.onSwitchSlot)callbacks.onSwitchSlot(id,targetRaw);
   else onRestore(targetRaw);
  });

  host.querySelectorAll<HTMLButtonElement>('[data-slot-start]').forEach(b=>b.onclick=()=>{
   const id=Number(b.dataset.slotStart) as SlotId;
   if(!saveLiveBeforeChange()){render();return;}
   vault.selectSlot(id);
   callbacks.onSwitchSlot?.(id,null);
  });

  host.querySelectorAll<HTMLButtonElement>('[data-slot-rename]').forEach(b=>b.onclick=()=>{
   confirmingDelete=null;confirmingLoad=null;editingSlot=Number(b.dataset.slotRename) as SlotId;statusNotice='';render();
   const input=host.querySelector<HTMLInputElement>(`#rename-input-${editingSlot}`);
   input?.focus();input?.select();
  });
  host.querySelectorAll<HTMLButtonElement>('[data-rename-cancel]').forEach(b=>b.onclick=()=>{editingSlot=null;render();});
  host.querySelectorAll<HTMLButtonElement>('[data-rename-save]').forEach(b=>b.onclick=()=>{
   const id=Number(b.dataset.renameSave) as SlotId;
   const input=host.querySelector<HTMLInputElement>(`#rename-input-${id}`);
   const res=vault.renameSlot(id,input?.value??'');
   editingSlot=null;
   statusNotice=res.ok?`Renamed Slot ${id} to "${res.label}".`:(res.error??'Could not rename slot.');
   callbacks.onSlotsChanged?.();
   render();
  });
  if(editingSlot){
   const input=host.querySelector<HTMLInputElement>(`#rename-input-${editingSlot}`);
   if(input)input.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();host.querySelector<HTMLButtonElement>(`[data-rename-save="${editingSlot}"]`)?.click();}
    if(e.key==='Escape'){e.preventDefault();editingSlot=null;render();}
   };
  }

  host.querySelectorAll<HTMLButtonElement>('[data-slot-duplicate]').forEach(b=>b.onclick=()=>{
   const id=Number(b.dataset.slotDuplicate) as SlotId;
   if(id===activeId&&!saveLiveBeforeChange()){render();return;}
   const res=vault.duplicateSlot(id);
   statusNotice=res.ok?`Duplicated Slot ${id} into Slot ${res.slotId}.`:(res.error??'Could not duplicate slot.');
   callbacks.onSlotsChanged?.();
   render();
  });

  host.querySelectorAll<HTMLButtonElement>('[data-slot-delete]').forEach(b=>b.onclick=()=>{
   editingSlot=null;confirmingLoad=null;confirmingDelete=Number(b.dataset.slotDelete) as SlotId;statusNotice='';render();
   host.querySelector<HTMLButtonElement>(`[data-delete-confirm="${confirmingDelete}"]`)?.focus();
  });
  host.querySelectorAll<HTMLButtonElement>('[data-delete-cancel]').forEach(b=>b.onclick=()=>{confirmingDelete=null;render();});
  host.querySelectorAll<HTMLButtonElement>('[data-delete-confirm]').forEach(b=>b.onclick=()=>{
   const id=Number(b.dataset.deleteConfirm) as SlotId;
   const wasActive=id===vault.activeSlotId;
   const res=vault.deleteSlot(id);
   confirmingDelete=null;
   if(!res.ok){statusNotice=res.error??'Could not delete slot.';render();return;}
   callbacks.onSlotsChanged?.();
   if(wasActive&&callbacks.onDeleteActive){
    callbacks.onDeleteActive(res.nextActiveSlotId,vault.read(res.nextActiveSlotId));
    return;
   }
   statusNotice=`Deleted Slot ${id}.`;
   render();
  });

  // Import & recovery preview
  const targetSelect=$<HTMLSelectElement>('#save-import-target');
  const updateConfirmButton=()=>{
   const targetId=Number(targetSelect.value) as SlotId;
   const target=vault.getSlot(targetId);
   const btn=$<HTMLButtonElement>('#save-confirm');
   btn.textContent=target.occupied||target.corrupt?`Replace ${target.label}`:`Import into ${target.label} (Empty)`;
  };
  targetSelect.onchange=updateConfirmButton;

  const review=(raw:string,fromBackup=false)=>{
   pending=null;pendingFromBackup=fromBackup;$('#save-preview').hidden=true;
   try{
    const value=parseGame(raw,vault.mode);const normalized=normalize(value);parseGame(normalized,vault.mode);pending=normalized;
    const defaultTarget=fromBackup?vault.activeSlotId:(vault.findEmptySlot()??vault.activeSlotId);
    targetSelect.value=String(defaultTarget);
    updateConfirmButton();
    $('#save-preview-text').textContent=`${String(value.name)} · Day ${value.day} · ${value.phase}. Choose an empty slot or replace an existing slot. Replacing an occupied slot first protects its previous save. The other mode is untouched.`;
    $('#save-preview').hidden=false;message('Review this save and choose a destination slot.');$('#save-confirm').focus();
   }catch(error){message(error instanceof Error?error.message:'This save could not be read.');}
  };

  host.querySelectorAll<HTMLButtonElement>('[data-backup]').forEach(b=>b.onclick=()=>review(copies[Number(b.dataset.backup)].raw,true));

  $('#save-export').onclick=()=>{
   try{
    const chosenId=Number($<HTMLSelectElement>('#save-export-slot').value) as SlotId;
    const raw=chosenId===activeId?(current()??vault.read(chosenId)):vault.read(chosenId);
    if(!raw)throw new Error('There is no readable save in that slot to export. Review a backup instead.');
    const data=exportGame(raw,vault.mode);
    if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    const link=$<HTMLAnchorElement>('#save-download');link.href=url;link.download=`office-hours-${vault.mode}-slot-${chosenId}-day-${parseGame(raw,vault.mode).day}.json`;link.hidden=false;
    $<HTMLTextAreaElement>('#save-transfer').value=data;message(`Export prepared for Slot ${chosenId}. Download it or copy the JSON. Your local saves have not changed.`);link.focus();
   }catch(error){message(error instanceof Error?error.message:'Could not prepare export.');}
  };
  $('#save-import').onclick=()=>review($<HTMLTextAreaElement>('#save-transfer').value,false);
  $<HTMLInputElement>('#save-file').onchange=async e=>{
   const file=(e.target as HTMLInputElement).files?.[0];if(!file)return;
   if(file.size>1_000_000){message('This file is larger than 1 MB.');return;}
   try{const raw=await file.text();if(!disposed)review(raw,false);}catch{if(!disposed)message('The file could not be read. Your saves have not changed.');}
  };
  $('#save-cancel').onclick=()=>{pending=null;$('#save-preview').hidden=true;message('Kept your current saves.');};
  $('#save-confirm').onclick=()=>{
   if(!pending)return;
   const targetId=Number(targetSelect.value) as SlotId;
   const live=current();
   if(live){
    const safety=vault.write(live,{checkpoint:true});
    if(!safety.ok){message(safety.error??'Could not save your current story. Export it before replacing it.');return;}
   }
   const targetHadPrimary=vault.hasPrimary(targetId);
   const result=vault.write(pending,{protect:targetHadPrimary||pendingFromBackup,slotId:targetId});
   if(!result.ok){message(result.error??'Could not import into that slot. Your current story is still in use.');return;}
   vault.selectSlot(targetId);
   const raw=pending;pending=null;
   callbacks.onSlotsChanged?.();
   onRestore(raw);
  };
 };

 render();
 return ()=>{disposed=true;if(url)URL.revokeObjectURL(url);};
}
