import {SHARED_UI,GAME_MODES} from './game-modes';
import {mountModeChooser} from './game-mode-ui';
import {studioVault,MAX_SLOTS,lastSaved,parseGame,type SlotId} from './save-vault';
import {mountSaveUI} from './save-ui';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/libre-caslon-display/400.css';
import './studio.css';
import './studio-living.css';
import { StudioEngine } from './studio-engine';
import { StudioScene } from './studio-scene';
import { renderStudioPanel } from './studio-panels';
import { mountFloorWorkbench } from './floor-workbench';
import { getStudioStoryViews, getActiveStudioMoment, getStudioWhispers, studioStoryBusy } from './studio-stories';
import { studioWorkerVoice } from './studio-world-voice';
import { renderStudioStory, renderStudioChronicle } from './studio-stories-ui';
import { StudioSound } from './studio-sound';
import './studio-stories-ui.css';
import { readOfficeLegacyFromStorage, legacyBonus } from './career-bridge';
import type { StudioAction,StudioFurnitureKind,StudioProject,StudioResult } from './studio-contract';

const $=<T extends HTMLElement=HTMLElement>(selector:string,root:ParentNode=document)=>root.querySelector<T>(selector)!;
const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const money=(value:number)=>`${value<0?'−':''}$${Math.abs(Math.round(value)).toLocaleString('en-US')}`;
const app=$('#studio-app'),modal=$('#studio-modal'),labels=$('#studio-labels'),canvas=$<HTMLCanvasElement>('#studio-world');
let restored:unknown=null, storageOK=true;
try{const raw=studioVault.read();if(raw)restored=parseGame(raw,'studio');}catch{storageOK=false;}
let engine=new StudioEngine(restored);
let scene:StudioScene;
let started=!!restored,paused=false,speed=1,modalOpen=false,modalClosable=true;
let targetNewSlot:SlotId|null=null;
let saveCleanup:(()=>void)|null=null;
let previousFocus:HTMLElement|null=null,panelCleanup:(()=>void)|null=null,workbenchCleanup:(()=>void)|null=null;
let currentPanel:Panel|null=null,selectedFurniture:string|undefined;
let visualTime=0,lastFrame=performance.now(),hudClock=0,saveClock=0,lastPhase=engine.state.phase;
let seenLogs=new Set(engine.state.logs.map(log=>log.id));
let activeBuild:{kind:StudioFurnitureKind;id?:string;col:number;row:number;rotation:0|1}|null=null;
let pointerDown:{x:number;y:number}|null=null;
let guideDismissed=!!restored;
let lastWorkerMarkup='';
let pulsePanel:'projects'|'team'|'market'='team';
let pulseTab:string|undefined;
const sound=new StudioSound();
let focusedStoryId:string|null=null, seenStoryIds=new Set<string>();
type Panel='projects'|'team'|'market'|'ledger'|'help'|'build'|'furniture';
const panelTitles:Record<Panel,string>={projects:'Work in progress',team:'Your people',market:'Win the next client',ledger:'Keep the doors open',help:'How to run this place',build:'Make room for ambition',furniture:'This part of the studio'};
const paths:Record<string,string>={build:'M3 3h18v18H3zM3 9h18M9 3v18M15 9v12M9 15h12',work:'M4 6h16v15H4zM8 6V3h8v3M8 11h8M8 15h5',team:'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M1 21v-3a7 7 0 0 1 14 0v3M18 4a4 4 0 0 1 0 8M19 15a6 6 0 0 1 4 6',market:'M3 12L12 3l9 9-9 9zM9 12h6M12 9v6',ledger:'M4 3h16v18H4zM8 7h8M8 11h8M8 15h3M8 18h6',close:'M6 6l12 12M18 6L6 18',back:'M15 4l-8 8 8 8',rotate:'M3 9a9 9 0 1 1 0 7M3 2v7h7',play:'M8 4l12 8-12 8z',pause:'M8 4v16M16 4v16',help:'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 4M12 18h.01',sun:'M12 3v2M12 19v2M3 12h2M19 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'};
const icon=(id:string)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[id]?`<path d="${paths[id]}"/>`:''}</svg>`;
paths.story='M4 4h6l2 2 2-2h6v16h-6l-2 2-2-2H4zM12 6v16M7 9h2M15 9h2M7 13h2M15 13h2';
paths.sound='M4 9h4l5-4v14l-5-4H4zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14';

function save(checkpoint=false){const res=studioVault.write(engine.save(),{checkpoint});storageOK=res.ok;}
function notify(title:string,message:string,bad=false){const host=$('#studio-toasts');const toast=document.createElement('div');toast.className=`studio-toast ${bad?'bad':''}`;toast.setAttribute('role','status');toast.title='Click to dismiss';toast.innerHTML=`<strong>${esc(title)}</strong><span>${esc(message)}</span>`;toast.onclick=()=>toast.remove();host.append(toast);setTimeout(()=>toast.remove(),4800);while(host.children.length>2)host.firstElementChild?.remove();}
function receive(result:StudioResult){for(const log of engine.state.logs)seenLogs.add(log.id);notify(result.title,result.message,!result.ok);save();syncView();if(engine.state.phase!=='playing')checkPhase();}
function resultAction(action:StudioAction){
 if(action.type==='dismiss'){const person=engine.state.workers.find(w=>w.id===action.id);if(!person)return;confirmAction(`Let ${person.name} go?`,`Pay ${money(person.salary)} severance. Team morale falls by 4; reassign their unfinished work.`,()=>applyAction(action),'Confirm dismissal');return;}
 applyAction(action);
}
function applyAction(action:StudioAction){const result=engine.act(action);receive(result);if(result.ok&&['train','bond-session','client-care','stage-review'].includes(action.type)){closeModal();return;}if(modalOpen&&currentPanel&&engine.state.phase==='playing')showPanel(currentPanel,selectedFurniture);}
function showStudioModes(){
 const wasStarted=started;
 const body=openModal(SHARED_UI.modes,'OFFICE HOURS',true,true);
 mountModeChooser(body,'studio',{beforeSwitch:()=>{if(!started)return true;save(true);return storageOK;},onBack:()=>{closeModal();if(!wasStarted)showIntro();},onSaves:showStudioSaves});
 if(!wasStarted){const close=$('.studio-close',modal);if(close)close.onclick=()=>{forceClose();showIntro();};}
}
function showStudioSaves(){
 const wasStarted=started;if(started)save(true);
 const body=openModal('Keep your studio safe.','SAVES & RECOVERY',true,true);
 saveCleanup=mountSaveUI(body,studioVault,()=>started?engine.save():null,value=>new StudioEngine(value).save(),raw=>{
  forceClose();engine=new StudioEngine(parseGame(raw,'studio'));restored=engine.state;started=true;targetNewSlot=null;lastPhase=engine.state.phase;seenLogs=new Set(engine.state.logs.map(l=>l.id));guideDismissed=true;syncView();checkPhase();
  notify('Studio restored',`Loaded ${studioVault.getSlot().label}. Previous readable saves stay in recovery.`);
 },{
  onSwitchSlot:(slotId,raw)=>{
   forceClose();
   if(raw){
    engine=new StudioEngine(parseGame(raw,'studio'));restored=engine.state;started=true;targetNewSlot=null;lastPhase=engine.state.phase;seenLogs=new Set(engine.state.logs.map(l=>l.id));guideDismissed=true;syncView();checkPhase();
    notify('Switched studio slot',`Loaded ${studioVault.getSlot(slotId).label}.`);
   }else{
    targetNewSlot=slotId;started=false;restored=null;engine=new StudioEngine();seenLogs=new Set();guideDismissed=false;showIntro();
   }
  },
  onDeleteActive:(nextSlotId,nextRaw)=>{
   forceClose();
   if(nextRaw){
    engine=new StudioEngine(parseGame(nextRaw,'studio'));restored=engine.state;started=true;targetNewSlot=null;lastPhase=engine.state.phase;seenLogs=new Set(engine.state.logs.map(l=>l.id));guideDismissed=true;syncView();checkPhase();
    notify('Studio slot deleted',`Switched to ${studioVault.getSlot(nextSlotId).label}.`);
   }else{
    engine=new StudioEngine();restored=null;started=false;targetNewSlot=nextSlotId;guideDismissed=false;seenLogs=new Set();showIntro();
   }
  },
  onSlotsChanged:()=>{syncView();}
 });
 if(!wasStarted){const close=$('.studio-close',modal);if(close)close.onclick=()=>{forceClose();showIntro();};}
}
function renderShell(){
 app.innerHTML=`<header class="studio-header"><a class="studio-back" href="/" aria-label="Return to office life">${icon('back')}</a><div class="studio-brand"><span>OFFICE HOURS</span><strong>Independent.</strong></div><div class="studio-day"><span id="studio-day">DAY 01 / 20</span><strong id="studio-time">09:00</strong></div><div class="studio-clock-controls"><button id="studio-pause" aria-label="Pause studio">${icon('pause')}</button><button id="studio-speed" aria-label="Change studio speed">1×</button></div><button class="studio-cash" id="studio-cash-button" aria-label="Open studio finances"><small>CASH AVAILABLE</small><strong id="studio-cash">$1,400</strong><span id="studio-burn"></span></button></header>
 <div class="studio-objective"><span class="studio-kicker" id="studio-objective-kicker">YOUR FIRST CLIENT</span><button id="studio-objective">Deliver a project. Build a reputation.</button><div class="studio-mini-progress"><i id="studio-goal-fill"></i></div><button id="studio-pulse" class="studio-pulse" hidden></button></div>
 <button class="studio-alert" id="studio-incident" hidden><span>YOUR CALL</span><strong></strong><small></small></button>
 <div class="studio-camera" aria-label="View controls"><button id="studio-rotate" aria-label="Rotate studio camera">${icon('rotate')}</button><button id="studio-zoom-in" aria-label="Zoom studio in">+</button><button id="studio-zoom-out" aria-label="Zoom studio out">−</button><button id="studio-view-reset" aria-label="Reset studio view">⌖</button></div>
 <div class="studio-guide" id="studio-guide"><button id="studio-dismiss-guide" aria-label="Dismiss first-day tip">${icon('close')}</button><span class="studio-kicker">THE FIRST MOVE</span><strong>You have a desk. Now make it a business.</strong><p>Your founder is working on the first client brief. Hire help or take a hands-on session to finish sooner.</p><button id="studio-guide-projects">Open the first project ${icon('work')}</button></div>
 <div id="studio-build-dock" hidden></div><div class="studio-floor-caption"><span id="studio-name"></span><small id="studio-capacity"></small></div>
 <nav class="studio-nav" aria-label="Studio management"><button data-panel="projects">${icon('work')}<span>Projects</span><i id="studio-project-count">1</i></button><button data-panel="team">${icon('team')}<span>Team</span></button><button data-panel="market">${icon('market')}<span>Clients</span></button><button data-panel="build">${icon('build')}<span>Build</span></button><button data-panel="ledger">${icon('ledger')}<span>Finances</span></button><button id="studio-end-day">${icon('sun')}<span>End day</span></button></nav>
 <footer class="studio-footer"><button id="studio-help">How to play</button><button id="studio-saves">Saves & recovery</button><button id="studio-modes">${esc(SHARED_UI.modes)}</button><span id="studio-save-label">Saved on this device</span></footer>`;
 $('#studio-pause').onclick=()=>togglePause();$('#studio-speed').onclick=()=>{speed=speed===1?2:speed===2?4:1;syncView();};
 $('#studio-cash-button').onclick=()=>showPanel('ledger');$('#studio-objective').onclick=()=>showPanel(engine.getSnapshot().activeProjects.length?'projects':'market');$('#studio-pulse').onclick=()=>showPanel(pulsePanel,undefined,pulseTab);$('#studio-incident').onclick=showIncident;
 $('#studio-rotate').onclick=()=>scene.rotate(Math.PI/4);$('#studio-zoom-in').onclick=()=>scene.zoom(.12);$('#studio-zoom-out').onclick=()=>scene.zoom(-.12);$('#studio-view-reset').onclick=()=>scene.resetCamera();
 $('#studio-guide-projects').onclick=()=>{guideDismissed=true;syncView();showPanel('projects');};$('#studio-dismiss-guide').onclick=()=>{guideDismissed=true;syncView();};
 app.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(b=>b.onclick=()=>showPanel(b.dataset.panel as Panel));
 $('#studio-help').onclick=()=>showPanel('help');$('#studio-saves').onclick=showStudioSaves;$('#studio-modes').onclick=showStudioModes;$('#studio-end-day').onclick=()=>confirmEndDay();
 const living=document.createElement('div');living.className='studio-living-controls';living.innerHTML=`<button id="studio-chronicle" aria-label="Open studio stories">${icon('story')}<span>Stories</span><i hidden></i></button><button id="studio-sound" aria-label="Turn studio sound on" aria-pressed="false">${icon('sound')}</button>`;app.append(living);
 const atmosphere=document.createElement('div');atmosphere.className='studio-atmosphere';atmosphere.id='studio-atmosphere';app.append(atmosphere);
 const invitation=document.createElement('button');invitation.className='studio-story-invitation';invitation.id='studio-story-invitation';invitation.hidden=true;app.append(invitation);
 $('#studio-chronicle').onclick=()=>showChronicle();$('#studio-story-invitation').onclick=()=>{const next=getActiveStudioMoment(engine.state)||getStudioStoryViews(engine.state).find(view=>view.status==='decision');if(next)showStory(next.id);};
 $('#studio-sound').onclick=async()=>{await sound.toggle();const button=$('#studio-sound');button.setAttribute('aria-pressed',String(sound.enabled));button.setAttribute('aria-label',sound.enabled?'Turn studio sound off':'Turn studio sound on');};
}
function syncView(){
 const snap=engine.getSnapshot(),s=snap.state;scene.sync(snap);
 const minutes=Math.floor(s.minute),hour=9+Math.floor(minutes/60);$('#studio-time').textContent=`${String(hour).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
 $('#studio-day').textContent=`DAY ${String(s.day).padStart(2,'0')}${s.wonCelebrated?' / OPEN ENDED':' / 20'}`;
 $('#studio-speed').textContent=`${speed}×`;$('#studio-pause').innerHTML=icon(paused?'play':'pause');$('#studio-pause').setAttribute('aria-label',paused?'Resume studio':'Pause studio');
 $('#studio-cash').textContent=money(s.cash);$('#studio-cash-button').classList.toggle('danger',s.cash<snap.dailyBurn);$('#studio-burn').textContent=`${money(snap.dailyBurn)} / day`;
 $('#studio-name').textContent=s.name;$('#studio-capacity').textContent=`${s.workers.length} ${s.workers.length===1?'person':'people'} · ${snap.capacity} desks · reputation ${Math.round(s.reputation)}`;
 $('#studio-project-count').textContent=String(snap.activeProjects.length);
 const held=snap.activeProjects.find(p=>p.production?.change?.status==='pending'||p.production?.stages.some(stage=>stage.status==='approval'));
 const ready=snap.activeProjects.find(p=>p.status==='review'),project=held||ready||snap.activeProjects[0];
 const stage=project?.production?.stages.find(stage=>stage.status!=='signed');
 $('#studio-objective-kicker').textContent=held?'PRODUCTION NEEDS YOUR CALL':ready?'READY FOR DELIVERY':project?'ON THE FLOOR':'YOUR NEXT MOVE';
 $('#studio-objective').textContent=project?`${project.production?.change?.status==='pending'?'Scope decision':stage?.status==='approval'?'Review '+stage.title:stage?.title||project.brief.title} · ${Math.min(100,Math.floor(project.workDone/project.workTotal*100))}%`:'Find a client who fits your team';
 $('#studio-goal-fill').style.width=`${Math.min(100,project?project.workDone/project.workTotal*100:0)}%`;
 const incident=$('#studio-incident');incident.hidden=!s.incident;if(s.incident){$('strong',incident).textContent=s.incident.title;$('small',incident).textContent='A decision is waiting';}
 $('#studio-guide').hidden=guideDismissed||!!activeBuild||modalOpen||!started;
 $('#studio-save-label').textContent=storageOK?`${studioVault.getSlot().label} · ${lastSaved(studioVault.info())}`:'Saving is unavailable · keep this tab open';
 document.body.classList.toggle('studio-is-paused',paused);document.body.classList.toggle('studio-is-building',!!activeBuild);
 for(const log of [...s.logs].reverse()){if(!seenLogs.has(log.id)){seenLogs.add(log.id);if(started)notify(log.title,log.text,log.kind==='bad');}}
 const pulse=$('#studio-pulse'),session=s.life?.sessions[0],returning=s.briefs.find(b=>b.returning),flagship=s.briefs.find(b=>b.flagship);
 const request=s.careers?.find(c=>s.workers.some(w=>w.id===c.workerId)&&c.request&&['open','promised'].includes(c.request.status));
 pulse.hidden=!session&&!request&&!returning&&!flagship;pulseTab=undefined;
 if(session){const names=session.workerIds.map(id=>s.workers.find(w=>w.id===id)?.name).filter(Boolean).join(' & ');const activity=session.kind==='training'?'Skill practice':session.kind==='mediation'?'Working things out':session.kind==='project-review'?'Client review':'Client check-in';pulsePanel=session.kind==='project-review'?'projects':session.kind==='client-care'?'market':'team';pulse.textContent=`${activity} · ${names} · ${Math.max(0,Math.ceil(session.ends-((s.day-1)*480+s.minute)))} min${paused?' · paused':''}`;}
 else if(request){pulsePanel='team';pulseTab='ambitions';pulse.textContent=`${s.workers.find(w=>w.id===request.workerId)?.name}: ${request.request!.status==='promised'?'promise due':'wants to talk'} · day ${request.request!.dueDay}`;}
 else if(returning){pulsePanel='market';pulse.textContent=`${returning.client} invited you back`;}
 else if(flagship){pulsePanel='market';pulse.textContent='A major commission is on the market';}
 syncStories();
 if(activeBuild)renderBuildDock();
}
function syncStories(){
 const views=getStudioStoryViews(engine.state),decisions=views.filter(view=>view.status==='decision');
 const badge=$('#studio-chronicle i');if(badge){badge.hidden=!decisions.length;badge.textContent=String(decisions.length);}
 const moment=getActiveStudioMoment(engine.state)||decisions[0],invitation=$('#studio-story-invitation');
 if(invitation){invitation.hidden=!moment||modalOpen||!!activeBuild||!started||engine.state.phase!=='playing';if(moment){const signature=moment.id+moment.chapter;if(invitation.dataset.story!==signature){invitation.dataset.story=signature;invitation.innerHTML=`<small>A STORY ON THE FLOOR</small><strong>${esc(moment.title)}</strong><span>${esc(moment.chapter)} · Focus on the conversation</span>`;}if(!seenStoryIds.has(signature)){seenStoryIds.add(signature);if(started)sound.cue('turning-point');}}}
 document.body.classList.toggle('studio-has-story',!!moment&&started&&engine.state.phase==='playing');
 const atmosphere=scene.getAtmosphere();$('#studio-atmosphere').textContent=atmosphere.label;
 document.body.dataset.studioPeriod=atmosphere.period;document.body.dataset.studioWeather=atmosphere.weather;
}
function showChronicle(focusSection?:'meridian'){
 if(!started)return;const body=openModal('The studio remembers.','PEOPLE / WORK / CONSEQUENCES',true,true);
 panelCleanup=renderStudioChronicle(body,engine.state,id=>showStory(id),()=>{
  const legacy=readOfficeLegacyFromStorage();
  if(!legacy){notify('No Meridian save found','Start a day in Office Hours (Meridian) to bring keepsakes and memories here.',true);return;}
  receive(engine.act({type:'sync-legacy',legacy}));
  showChronicle('meridian');
 },focusSection);
}
function showStory(id:string){
 const view=getStudioStoryViews(engine.state).find(item=>item.id===id);if(!view)return;
 const body=openModal(view.title,'A STORY ON THE FLOOR',true);focusedStoryId=id;document.body.classList.add('studio-story-open');scene.focusStory(view);
 panelCleanup=renderStudioStory(body,view,choiceId=>{
   const result=engine.act({type:'story-choice',storyId:id,choiceId});
   if(result.ok){sound.cue('choice');receive(result);closeModal();}else{receive(result);showStory(id);}
 },closeModal);
}
function togglePause(){if(modalOpen||activeBuild||engine.state.phase!=='playing'||!started)return;paused=!paused;syncView();}
function openModal(title:string,kicker:string,closable=true,wide=false){
 if(!modalOpen)previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;disposePanel();cancelBuild();modalOpen=true;modalClosable=closable;currentPanel=null;
 app.setAttribute('inert','');canvas.setAttribute('inert','');labels.setAttribute('inert','');
 modal.innerHTML=`<div class="studio-backdrop"><section class="studio-dialog ${wide?'wide':''}" role="dialog" aria-modal="true" aria-labelledby="studio-dialog-title"><header><div><span class="studio-kicker">${esc(kicker)}</span><h1 id="studio-dialog-title">${esc(title)}</h1></div>${closable?`<button class="studio-close" aria-label="Close studio panel">${icon('close')}</button>`:''}</header><div class="studio-dialog-content"></div><div class="studio-dialog-foot">The clock pauses while you decide.</div></section></div>`;
 if(closable){$('.studio-close',modal).onclick=closeModal;$('.studio-backdrop',modal).onclick=e=>{if(e.target===e.currentTarget)closeModal();};}
 requestAnimationFrame(()=>modal.querySelector<HTMLElement>('button,input,select')?.focus());syncView();return $('.studio-dialog-content',modal);
}
function disposePanel(){panelCleanup?.();panelCleanup=null;workbenchCleanup?.();workbenchCleanup=null;saveCleanup?.();saveCleanup=null;document.body.classList.remove('studio-workbench-open','studio-story-open');if(focusedStoryId){focusedStoryId=null;scene.focusStory(null);}}
function closeModal(){if(!modalClosable)return;disposePanel();modal.innerHTML='';modalOpen=false;currentPanel=null;app.removeAttribute('inert');canvas.removeAttribute('inert');labels.removeAttribute('inert');if(previousFocus?.isConnected)previousFocus.focus();syncView();}
function forceClose(){modalClosable=true;closeModal();}
function showPanel(panel:Panel,furnitureId?:string,initialTab?:string){
 if(!started||engine.state.phase!=='playing'){checkPhase();return;}
 selectedFurniture=furnitureId;const body=openModal(panelTitles[panel],panel==='build'?'BUILD YOUR STUDIO':'INDEPENDENT / MANAGEMENT',true,panel==='market'||panel==='team'||panel==='projects');currentPanel=panel;
 panelCleanup=renderStudioPanel(body,engine,panel,{onAction:resultAction,onRefresh:()=>showPanel(panel,furnitureId),onBuild:beginBuild,onMove:beginMove,onManual:openManual,onClose:closeModal,selectedFurnitureId:furnitureId,initialTab});
}
function confirmAction(title:string,message:string,action:()=>void,label='Confirm'){
 const body=openModal(title,'YOUR DECISION');body.innerHTML=`<p class="studio-intro">${esc(message)}</p><div class="studio-action-row"><button class="studio-secondary" id="studio-confirm-no">Go back</button><button class="studio-primary" id="studio-confirm-yes">${esc(label)}</button></div>`;
 $('#studio-confirm-no').onclick=closeModal;$('#studio-confirm-yes').onclick=()=>{closeModal();action();};
}
function confirmEndDay(){
 if(engine.state.phase!=='playing')return;
 const held=engine.getSnapshot().activeProjects.filter(project=>project.production?.change?.status==='pending'||project.production?.stages.some(stage=>stage.status==='approval')&&!engine.state.life.sessions.some(session=>session.projectId===project.id));
 const due=engine.state.careers?.filter(career=>engine.state.workers.some(worker=>worker.id===career.workerId)&&career.request&&['open','promised'].includes(career.request.status)&&career.request.dueDay<=engine.state.day)??[];
 let message=held.length?`${held.length} commission${held.length===1?' is':'s are'} waiting for your decision and cannot progress. Other work continues until 17:00.`:'Your team keeps working until 17:00.';
 if(due.length)message+=` ${due.length} staff commitment${due.length===1?' reaches its':'s reach their'} deadline at closing.`;
 const stories=getStudioStoryViews(engine.state).filter(view=>view.status==='decision'&&view.dueAt<=engine.state.day*480);if(stories.length)message+=` ${stories.length} story decision${stories.length===1?' is':'s are'} due today. Open Stories if you want to respond first.`;
 message+=' Project deadlines and unresolved situations still apply, then wages and rent are paid.';
 confirmAction('Let the rest of the shift run?',message,()=>{engine.tick(Math.max(0,480-engine.state.minute));save();syncView();checkPhase();},'Finish the shift');
}
function showIntro(){
 const legacy=readOfficeLegacyFromStorage();
 const bonus=legacy?legacyBonus(legacy):null;
 const legacyCard=legacy&&bonus?`<label class="studio-legacy-card"><input type="checkbox" id="carry-meridian" checked><div><span class="studio-kicker">CARRY OVER FROM MERIDIAN</span><strong>${esc(legacy.playerName)} · Day ${legacy.day} (${esc(legacy.roleTitle)})</strong><small>${legacy.keepsakes.length} keepsake${legacy.keepsakes.length===1?'':'s'} · ${legacy.memories.length} memor${legacy.memories.length===1?'y':'ies'} · ${esc(bonus.reason)}</small></div></label>`:'';
 const slots=studioVault.listSlots(),occupied=slots.filter(s=>s.occupied),activeSlot=studioVault.getSlot(),emptySlot=studioVault.findEmptySlot();
 const destSlot=targetNewSlot??emptySlot;
 const body=openModal('A studio of your own.','OFFICE HOURS / INDEPENDENT',false);
 const activeSummary=occupied.length?`<div class="studio-slot-banner"><strong>Saved studios (${occupied.length}/${MAX_SLOTS})</strong><span>${activeSlot.occupied&&activeSlot.summary?`Active: ${esc(activeSlot.label)} · ${esc(activeSlot.summary.name)} · Day ${activeSlot.summary.day}`:`${occupied.length} saved studio${occupied.length===1?'':'s'} available to load`}</span><div class="studio-slot-list">${occupied.map(s=>`<button type="button" data-intro-load="${s.id}"><strong>Load Slot ${s.id}: ${esc(s.label)}</strong><small>${s.summary?`${esc(s.summary.name)} · Day ${s.summary.day} · ${money(s.summary.cash??0)}`:''}${s.updatedAt?` · ${esc(new Date(s.updatedAt).toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}))}`:''}</small></button>`).join('')}</div></div>`:'';
 const slotHint=destSlot!==null&&!studioVault.hasPrimary(destSlot)?`Starts in empty Slot ${destSlot} (${occupied.length}/${MAX_SLOTS} slots used). Existing studios stay intact.`:destSlot!==null?`Targeting Slot ${destSlot} (${studioVault.getSlot(destSlot).label}).`:`All ${MAX_SLOTS} slots are full — you’ll choose which slot to replace.`;
 body.innerHTML=`${activeSummary}<p class="studio-intro">${GAME_MODES.studio.goal}</p><label class="studio-name-field">STUDIO NAME<input id="new-studio-name" maxlength="28" value="Second Floor Studio" autocomplete="off"></label><label class="studio-name-field">SLOT LABEL (OPTIONAL)<input id="new-studio-slot-label" maxlength="28" placeholder="Slot ${destSlot??activeSlot.id}" autocomplete="off"></label>${legacyCard}<p class="studio-intro-detail">${esc(slotHint)}</p><div class="studio-intro-goal"><strong>THE CHALLENGE</strong><span>Deliver 8 projects · Earn $8,000 · Reach 65 reputation</span></div><p class="studio-intro-detail">Lead a commission from discovery to launch. Review the work, negotiate scope and earn each payment. Your people have ambitions of their own—and remember what you promised.</p><button class="studio-primary full" id="begin-studio">${destSlot!==null&&!studioVault.hasPrimary(destSlot)?`Unlock the front door (Slot ${destSlot})`:'Unlock the front door'}</button><button class="studio-secondary full" id="intro-saves">${occupied.length?'Switch or manage slots':'Saves & recovery'}</button><button class="studio-secondary full" id="intro-modes">${esc(SHARED_UI.modes)}</button><a class="studio-return" href="/">Return to office life</a>`;
 body.insertAdjacentHTML('afterbegin','<p class="game-eyebrow">'+GAME_MODES.studio.role+' Separate saves from Office life.</p>');
 $('#intro-saves').onclick=showStudioSaves;$('#intro-modes').onclick=showStudioModes;
 body.querySelectorAll<HTMLButtonElement>('[data-intro-load]').forEach(btn=>btn.onclick=()=>{
  const id=Number(btn.dataset.introLoad) as SlotId;
  const target=studioVault.getSlot(id);
  confirmAction(`Load ${target.label}?`,`Open ${target.summary?.name??target.label} (Day ${target.summary?.day??1}) from Slot ${id}.`,()=>{
   const raw=studioVault.read(id);if(!raw){notify('Could not read slot','Check Saves & recovery.',true);showIntro();return;}
   studioVault.selectSlot(id);engine=new StudioEngine(parseGame(raw,'studio'));restored=engine.state;started=true;targetNewSlot=null;lastPhase=engine.state.phase;seenLogs=new Set(engine.state.logs.map(l=>l.id));guideDismissed=true;forceClose();syncView();checkPhase();
  },'Load studio');
 });
 if(studioVault.hasPrimary()&&!studioVault.read()){const warning=document.createElement('p');warning.className='save-warning';warning.textContent='An unreadable studio save exists in the active slot. Check Saves & recovery before replacing it.';body.prepend(warning);}
 $('#begin-studio').onclick=()=>{
  const name=$<HTMLInputElement>('#new-studio-name').value;
  const label=$<HTMLInputElement>('#new-studio-slot-label').value;
  const carry=legacy&&document.querySelector<HTMLInputElement>('#carry-meridian')?.checked?legacy:undefined;
  if(destSlot!==null&&!studioVault.hasPrimary(destSlot)){beginNewStudio(name,label,destSlot,carry);return;}
  if(destSlot!==null){
   const meta=studioVault.getSlot(destSlot);
   confirmAction(`Replace ${meta.label}?`,`Check Saves & recovery first if you want to keep ${meta.label}. This replaces Slot ${destSlot} only.`,()=>beginNewStudio(name,label,destSlot,carry),'Replace studio');
   return;
  }
  const replaceBody=openModal('All 5 slots are full','CHOOSE A SLOT TO REPLACE');
  replaceBody.innerHTML=`<p class="studio-intro">Choose which studio slot to replace. Its previous save will be protected in recovery copies first.</p><div class="studio-slot-list">${slots.map(s=>`<button type="button" data-replace-studio="${s.id}"><strong>Slot ${s.id}: ${esc(s.label)}</strong><small>${s.summary?`${esc(s.summary.name)} · Day ${s.summary.day} · ${money(s.summary.cash??0)}`:'Unreadable save'}</small></button>`).join('')}</div><button class="studio-secondary full" id="cancel-replace">Go back</button>`;
  $('#cancel-replace').onclick=()=>{forceClose();showIntro();};
  replaceBody.querySelectorAll<HTMLButtonElement>('[data-replace-studio]').forEach(btn=>btn.onclick=()=>{
   const id=Number(btn.dataset.replaceStudio) as SlotId;
   const meta=studioVault.getSlot(id);
   confirmAction(`Replace ${meta.label}?`,`Start "${name.trim()||'Second Floor Studio'}" in Slot ${id}. The previous studio stays in that slot’s recovery copies.`,()=>beginNewStudio(name,label,id,carry),'Replace studio');
  });
 };
}
function beginNewStudio(input:string,slotLabel?:string,slotId?:SlotId,carry?:ReturnType<typeof readOfficeLegacyFromStorage>){
 const destSlot=slotId??studioVault.findEmptySlot()??studioVault.activeSlotId;
 const name=input.trim()||'Second Floor Studio',candidate=new StudioEngine(undefined,name,carry??undefined),previous=studioVault.read(destSlot),stored=studioVault.write(candidate.save(),{protect:!!previous,slotId:destSlot,label:slotLabel?.trim()||undefined});
 if(previous&&!stored.ok){notify('Could not protect the previous studio',stored.error||'Export it before replacing it.',true);showIntro();return;}
 studioVault.selectSlot(destSlot);targetNewSlot=null;engine=candidate;restored=engine.state;seenLogs=new Set(engine.state.logs.map(log=>log.id));started=true;lastPhase=engine.state.phase;storageOK=stored.ok;forceClose();syncView();
}
function checkPhase(){
 const phase=engine.state.phase;if(phase==='playing'){lastPhase=phase;return;}
 if(modalOpen&&lastPhase===phase&&modal.dataset.phase===phase)return;
 lastPhase=phase;forceClose();
 if(phase==='review')showDayReview();else showEnding();modal.dataset.phase=phase;
}
function showDayReview(){
 const s=engine.state,review=s.reviews[0];const body=openModal(review?.headline||'The doors close for today.',`DAY ${s.day} / CLOSE OF BUSINESS`,false);
 body.innerHTML=`<div class="studio-review-amount ${review&&review.net<0?'negative':''}"><small>NET TODAY</small><strong>${money(review?.net||0)}</strong></div><dl class="studio-review-lines"><div><dt>Client payments</dt><dd>${money(review?.revenue||0)}</dd></div><div><dt>Team wages</dt><dd>−${money(review?.wages||0)}</dd></div><div><dt>Rent & overhead</dt><dd>−${money(review?.rent||0)}</dd></div><div><dt>Cash remaining</dt><dd>${money(s.cash)}</dd></div></dl><p class="studio-intro-detail">${s.cash<engine.getSnapshot().dailyBurn?'Cash is tight. Tomorrow, finish work before taking on more costs.':'Your people recover overnight. Tomorrow brings a new client market.'}</p><div class="studio-review-score"><span>${s.delivered} / 8 deliveries</span><span>${money(s.revenue)} / $8,000</span><span>${Math.round(s.reputation)} / 65 reputation</span></div>${s.cash<0&&!s.debtUsed?'<p class="studio-intro-detail">Your bills need covering before tomorrow. Rescue credit adds $1,200; repay $1,560 through $80 nightly installments.</p><button class="studio-secondary full" id="studio-review-loan">Use the one-time rescue credit</button>':''}<button class="studio-primary full" id="studio-next-day">${s.day>=20&&!s.wonCelebrated?'See the launch verdict':'Open for day '+(s.day+1)}</button>`;
 if($('#studio-review-loan'))$('#studio-review-loan').onclick=()=>{receive(engine.act({type:'loan'}));showDayReview();};
 $('#studio-next-day').onclick=()=>{const r=engine.act({type:'next-day'});forceClose();receive(r);checkPhase();};
}
function showEnding(){
 const s=engine.state,won=s.phase==='won';const body=openModal(won?'You made a place worth working.':'The studio has reached a turning point.',won?'TWENTY DAYS / YOUR OWN SUCCESS':'INDEPENDENT / THE RESULT',false);
 body.innerHTML=`<p class="studio-intro">${won?'Clients know your name. The work paid for the people, the space and another tomorrow. Your studio can keep growing.':esc(s.logs[0]?.text||'This run could not meet its commitments. Start again with what you learned about cash, capacity and deadlines.')}</p><div class="studio-ending-grid"><div><strong>${s.delivered}</strong><span>Projects delivered</span></div><div><strong>${money(s.revenue)}</strong><span>Revenue earned</span></div><div><strong>${Math.round(s.reputation)}</strong><span>Reputation</span></div></div>${won?'<button class="studio-primary full" id="studio-keep-going">Keep running the studio</button>':''}<button class="studio-secondary full" id="studio-new-run">Start a new studio</button><a class="studio-return" href="/">Return to office life</a>`;
 if(won)$('#studio-keep-going').onclick=()=>{const r=engine.act({type:'continue'});forceClose();receive(r);};
 $('#studio-new-run').onclick=()=>{save();targetNewSlot=studioVault.findEmptySlot();engine=new StudioEngine();started=false;guideDismissed=false;seenLogs=new Set();forceClose();showIntro();};
}
function showIncident(){
 const incident=engine.state.incident;if(!incident)return;
 const body=openModal(incident.title,'SOMETHING NEEDS YOU');body.innerHTML=`<p class="studio-intro">${esc(incident.body)}</p><div class="studio-decisions">${incident.options.map(option=>`<button data-incident="${esc(option.id)}"><strong>${esc(option.label)}</strong><span>${esc(option.detail)}</span></button>`).join('')}</div>`;
 body.querySelectorAll<HTMLButtonElement>('[data-incident]').forEach(button=>button.onclick=()=>{closeModal();receive(engine.act({type:'incident',optionId:button.dataset.incident!}));});
}
function openManual(projectId:string){
 const project=engine.state.projects.find(p=>p.id===projectId&&p.status==='active');if(!project)return;
 if(studioStoryBusy(engine.state,'founder')||engine.state.life?.sessions.some(session=>session.workerIds.includes(engine.state.workers.find(w=>w.founder)?.id||''))){notify('Your founder is occupied','Finish the scheduled conversation before taking on hands-on work.',true);return;}
 if(project.manualDay===engine.state.day){notify('Your focused session is already used','You can take another hands-on session for this project tomorrow.');return;}
 if(engine.state.minute+60>480||project.deadline<=(engine.state.day-1)*480+engine.state.minute+60){notify('Not enough time today','A focused session needs one hour before the studio closes.',true);return;}
 const stage=project.production?.stages.find(stage=>stage.status!=='signed');
 if(project.production&&(stage?.status!=='working'||project.production.change?.status==='pending')){notify('A decision comes first','Review the current stage or resolve the requested scope change before doing more work.',true);return;}
 const kind=({design:'sequence',analysis:'signal',engineering:'circuit',people:'sequence'} as const)[stage?.skill??project.brief.skill];
 const body=openModal(project.brief.title,'FOUNDER / HANDS ON',true,true);document.body.classList.add('studio-workbench-open');let completed=false;
 workbenchCleanup=mountFloorWorkbench(body,{kind,seed:engine.state.seed+project.id.split('').reduce((sum,c)=>sum+c.charCodeAt(0),0)+engine.state.day*17,difficulty:project.requiredQuality>=80?'demanding':'standard',title:`Focus session · ${project.brief.title}`,onCancel:closeModal,onComplete:quality=>{if(completed)return;completed=true;closeModal();receive(engine.act({type:'manual',projectId,quality}));}});
}
function beginBuild(kind:StudioFurnitureKind){
 closeModal();const snap=engine.getSnapshot();activeBuild={kind,col:0,row:0,rotation:0};
 outer:for(let row=0;row<snap.rows;row++)for(let col=0;col<snap.cols;col++)if(engine.canPlace(kind,col,row,0).ok){activeBuild.col=col;activeBuild.row=row;break outer;}
 scene.setBuildMode(true);guideDismissed=true;syncView();updateGhost();$('#studio-build-confirm')?.focus();
}
function beginMove(id:string){const furniture=engine.state.furniture.find(item=>item.id===id);if(!furniture)return;closeModal();activeBuild={kind:furniture.kind,id,col:furniture.col,row:furniture.row,rotation:furniture.rotation};scene.setBuildMode(true);scene.setSelection(id);syncView();updateGhost();$('#studio-build-confirm')?.focus();}
function cancelBuild(){if(!activeBuild)return;activeBuild=null;scene.clearGhost();scene.setBuildMode(false);scene.setSelection(null);const dock=$('#studio-build-dock');if(dock){dock.hidden=true;dock.innerHTML='';}document.body.classList.remove('studio-is-building');}
function updateGhost(){if(!activeBuild)return;const b=activeBuild,valid=engine.canPlace(b.kind,b.col,b.row,b.rotation,b.id);scene.setGhost(b.kind,b.col,b.row,b.rotation,valid.ok);const button=$<HTMLButtonElement>('#studio-build-confirm');if(button)button.disabled=!valid.ok;const note=$('#studio-build-note');if(note)note.textContent=valid.ok?`Tile ${b.col+1}, ${b.row+1} · ${b.id?'Moving existing furniture':money(engine.getSnapshot().catalog.find(item=>item.kind===b.kind)?.price||0)}`:valid.reason;}
function renderBuildDock(){
 const dock=$('#studio-build-dock');if(!activeBuild){dock.hidden=true;return;}dock.hidden=false;const b=activeBuild,item=engine.getSnapshot().catalog.find(i=>i.kind===b.kind);
 const signature=`${b.kind}:${b.id||''}`;if(dock.dataset.signature!==signature||!dock.innerHTML){dock.dataset.signature=signature;dock.innerHTML=`<div><span class="studio-kicker">${b.id?'REARRANGE':'BUILD MODE'}</span><strong>${esc(item?.name||b.kind)}</strong><p id="studio-build-note"></p></div><div class="studio-build-directions" aria-label="Move placement cursor"><button data-grid="0,-1" aria-label="Move placement back">↑</button><button data-grid="-1,0" aria-label="Move placement left">←</button><button data-grid="0,1" aria-label="Move placement forward">↓</button><button data-grid="1,0" aria-label="Move placement right">→</button></div><button id="studio-build-rotate" class="studio-secondary">Rotate <kbd>R</kbd></button><button id="studio-build-confirm" class="studio-primary">${b.id?'Move here':'Place here'}</button><button id="studio-build-cancel" class="studio-secondary">Cancel</button><small>Tap a floor tile · Arrows move · Enter confirms</small>`;
 $('#studio-build-rotate').onclick=()=>{if(activeBuild){activeBuild.rotation=activeBuild.rotation?0:1;updateGhost();}};$('#studio-build-confirm').onclick=commitBuild;$('#studio-build-cancel').onclick=()=>{cancelBuild();syncView();};dock.querySelectorAll<HTMLButtonElement>('[data-grid]').forEach(button=>button.onclick=()=>{const [x,z]=button.dataset.grid!.split(',').map(Number);moveGhost(x,z);});}
 updateGhost();
}
function moveGhost(dx:number,dz:number){if(!activeBuild)return;const snap=engine.getSnapshot();activeBuild.col=Math.max(0,Math.min(snap.cols-1,activeBuild.col+dx));activeBuild.row=Math.max(0,Math.min(snap.rows-1,activeBuild.row+dz));updateGhost();}
function commitBuild(){if(!activeBuild)return;const b={...activeBuild};const action:StudioAction=b.id?{type:'move',id:b.id,col:b.col,row:b.row,rotation:b.rotation}:{type:'place',kind:b.kind,col:b.col,row:b.row,rotation:b.rotation};const r=engine.act(action);if(r.ok){cancelBuild();guideDismissed=true;}receive(r);}
function handlePick(clientX:number,clientY:number){
 if(modalOpen||!started||engine.state.phase!=='playing')return;
 const picked=scene.pick(clientX,clientY);if(!picked)return;
 if(activeBuild){activeBuild.col=picked.col;activeBuild.row=picked.row;updateGhost();return;}
 if(picked.keepsakeShelf){showChronicle('meridian');return;}
 if(picked.workerId){const story=getStudioStoryViews(engine.state).find(view=>view.status==='decision'&&view.workerIds.includes(picked.workerId!));if(story)showStory(story.id);else showPanel('team');return;}
 if(picked.furnitureId){scene.setSelection(picked.furnitureId);showPanel('furniture',picked.furnitureId);return;}
}
canvas.addEventListener('pointerdown',e=>{pointerDown={x:e.clientX,y:e.clientY};});
canvas.addEventListener('pointerup',e=>{if(pointerDown&&Math.hypot(e.clientX-pointerDown.x,e.clientY-pointerDown.y)<10)handlePick(e.clientX,e.clientY);pointerDown=null;});
canvas.addEventListener('pointermove',e=>{if(!activeBuild||e.pointerType==='touch'||modalOpen)return;const pick=scene.pick(e.clientX,e.clientY);if(pick){activeBuild.col=pick.col;activeBuild.row=pick.row;updateGhost();}});
canvas.addEventListener('wheel',e=>{if(modalOpen)return;e.preventDefault();scene.zoom(e.deltaY>0?-.07:.07);},{passive:false});
document.addEventListener('keydown',e=>{
 if(e.key==='Tab'&&modalOpen){const focusables=Array.from(modal.querySelectorAll<HTMLElement>('button:not([disabled]),input,select,a[href],[tabindex="0"]')).filter(node=>node.offsetParent!==null);if(!focusables.length)return;if(e.shiftKey&&document.activeElement===focusables[0]){e.preventDefault();focusables.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===focusables.at(-1)){e.preventDefault();focusables[0].focus();}return;}
 if(e.key==='Escape'){if(modalOpen){closeModal();return;}if(activeBuild){cancelBuild();syncView();return;}togglePause();return;}
 if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLTextAreaElement||modalOpen)return;
 if((e.target instanceof HTMLButtonElement||(e.target instanceof Element&&e.target.closest('a')))&&(e.key===' '||e.key==='Enter'))return;
 if(activeBuild){const dirs:Record<string,[number,number]>={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};if(dirs[e.key]){e.preventDefault();moveGhost(...dirs[e.key]);}if(e.key.toLowerCase()==='r'){e.preventDefault();activeBuild.rotation=activeBuild.rotation?0:1;updateGhost();}if(e.key==='Enter'){e.preventDefault();commitBuild();}return;}
 if(!started||e.repeat)return;const key=e.key.toLowerCase();if(key===' '){e.preventDefault();togglePause();}if(key==='b')showPanel('build');if(key==='p')showPanel('projects');if(key==='t')showPanel('team');if(key==='m')showPanel('market');if(key==='q')scene.rotate(-Math.PI/4);if(key==='r')scene.rotate(Math.PI/4);
});
labels.addEventListener('click',e=>{const emptyDesk=(e.target as Element).closest<HTMLButtonElement>('[data-empty-desk]');if(emptyDesk){const id=emptyDesk.dataset.emptyDesk!;scene.setSelection(id);showPanel('furniture',id);return;}const story=(e.target as Element).closest<HTMLButtonElement>('[data-story]');if(story){showStory(story.dataset.story!);return;}if((e.target as Element).closest('[data-production-board]')){showPanel('projects');return;}const button=(e.target as Element).closest<HTMLButtonElement>('[data-person]');if(button){const view=getStudioStoryViews(engine.state).find(item=>item.status==='decision'&&item.workerIds.includes(button.dataset.person!));if(view)showStory(view.id);else showPanel('team');}});
window.addEventListener('resize',()=>scene?.resize());window.addEventListener('pagehide',()=>{if(started)save();});
type FloorLabelItem={id:string;x:number;y:number;w:number;h:number;anchor:'bottom'|'top';priority:number;render:(x:number,y:number)=>string};
function labelRect(item:{x:number;y:number;w:number;h:number;anchor:'bottom'|'top'}){
 const left=item.x-item.w/2,top=item.anchor==='bottom'?item.y-item.h:item.y;
 return{left,right:left+item.w,top,bottom:top+item.h};
}
function rectsOverlap(a:{left:number;right:number;top:number;bottom:number},b:{left:number;right:number;top:number;bottom:number},gap=6){
 return a.left-gap<b.right&&a.right+gap>b.left&&a.top-gap<b.bottom&&a.bottom+gap>b.top;
}
function updateWorkerLabels(){
 if(!started||modalOpen||activeBuild){labels.hidden=true;return;}labels.hidden=false;
 const compact=innerWidth<=650,minTop=compact?112:114,maxBottom=innerHeight-(compact?102:112),gap=6;
 const visible=scene.getWorkers().filter(worker=>worker.x>30&&worker.x<innerWidth-30&&worker.y>145&&worker.y<innerHeight-160);
 const items:FloorLabelItem[]=[];
 const workerById=new Map<string,{x:number;y:number;w:number;h:number}>();
 for(const worker of visible){
  const person=engine.state.workers.find(w=>w.id===worker.id);if(!person)continue;
  const project=engine.state.projects.find(p=>p.id===person.projectId);
  const session=engine.state.life?.sessions.find(item=>item.workerIds.includes(person.id));
  const remaining=session?Math.max(0,Math.ceil(session.ends-((engine.state.day-1)*480+engine.state.minute))):0;
  const name=person.founder?'You':person.name;
  const status=session?`${session.kind==='training'?'Practising '+session.skill:session.kind==='mediation'?'Working things out':session.kind==='project-review'?'Client review':'Client check-in'} · ${remaining} min`:person.onBreak?'Taking a break':project&&['Working','Planning','Reviewing work'].includes(worker.activity)?`${Math.floor(project.workDone/project.workTotal*100)}% · ${project.brief.skill}`:worker.activity;
  const w=Math.min(compact?132:180,Math.max(compact?76:96,Math.max(name.length*7.4,status.length*5.4)+24)),h=compact?38:44;
  items.push({
   id:`worker:${worker.id}`,x:Math.round(worker.x),y:Math.round(worker.y),w,h,anchor:'bottom',priority:session?4:person.founder?3.5:3,
   render:(x,y)=>`<button class="studio-person ${session?'in-session':person.fatigue>75?'tired':''}" data-person="${esc(worker.id)}" style="left:${Math.round(x)}px;top:${Math.round(y)}px" aria-label="${esc(person.name+' · '+status)}"><span>${esc(name)}</span><small>${esc(status)}</small></button>`
  });
 }
 for(const emptyDesk of scene.getEmptyDeskLabels?.()??[]){
  if(emptyDesk.x>55&&emptyDesk.x<innerWidth-55&&emptyDesk.y>145&&emptyDesk.y<innerHeight-155){
   const w=Math.min(compact?160:200,Math.max(115,emptyDesk.label.length*6.6+28)),h=compact?38:42;
   items.push({
    id:`desk:${emptyDesk.furnitureId}`,x:Math.round(emptyDesk.x),y:Math.round(emptyDesk.y),w,h,anchor:'bottom',priority:2.2,
    render:(x,y)=>`<button class="studio-empty-desk-label is-${esc(emptyDesk.kind)}" data-empty-desk="${esc(emptyDesk.furnitureId)}" style="left:${Math.round(x)}px;top:${Math.round(y)}px" aria-label="${esc(emptyDesk.label)} · See why it is empty"><span>${esc(emptyDesk.label)}</span><small>See why</small></button>`
   });
  }
 }
 const board=scene.getProductionBoardLabel?.();
 if(board&&board.x>80&&board.x<innerWidth-80&&board.y>120&&board.y<innerHeight-155){
  const w=Math.min(compact?155:220,Math.max(126,board.label.length*6.8+30)),h=compact?46:54;
  items.push({
   id:'board',x:Math.round(board.x),y:Math.round(board.y),w,h,anchor:'bottom',priority:2,
   render:(x,y)=>`<button class="studio-board-label" data-production-board style="left:${Math.round(x)}px;top:${Math.round(y)}px" aria-label="Open production board"><span>PRODUCTION</span><strong>${esc(board.label)}</strong></button>`
  });
 }
 const marker=scene.getStoryMarker();
 if(marker&&marker.x>50&&marker.x<innerWidth-50&&marker.y>150&&marker.y<innerHeight-130){
  items.push({
   id:'marker',x:Math.round(marker.x),y:Math.round(marker.y),w:compact?88:98,h:compact?40:44,anchor:'bottom',priority:5,
   render:(x,y)=>`<button class="studio-story-marker" data-story="${esc(marker.storyId)}" style="left:${Math.round(x)}px;top:${Math.round(y)}px" aria-label="Focus on ${esc(marker.title)}">${icon('story')}<span>Listen</span></button>`
  });
 }
 // Resolve collisions deterministically: higher-priority labels keep their anchor, lower-priority nudge vertically.
 items.sort((a,b)=>b.priority-a.priority||a.y-b.y||a.x-b.x);
 const placed:{left:number;right:number;top:number;bottom:number}[]=[];
 const resolveY=(item:FloorLabelItem,baseY:number)=>{
  const candidates=[baseY];
  const rect0=labelRect({...item,y:baseY});
  const blockers=placed.filter(p=>rectsOverlap(rect0,p,gap));
  if(blockers.length){
   const topMost=Math.min(...blockers.map(p=>p.top));
   const bottomMost=Math.max(...blockers.map(p=>p.bottom));
   candidates.push(item.anchor==='bottom'?topMost-gap:topMost-gap-item.h);
   candidates.push(item.anchor==='bottom'?bottomMost+gap+item.h:bottomMost+gap);
  }
  const minY=item.anchor==='bottom'?minTop+item.h:minTop;
  const maxY=item.anchor==='bottom'?maxBottom:maxBottom-item.h;
  const fits=(y:number)=>{const r=labelRect({...item,y});return y>=minY&&y<=maxY&&placed.every(p=>!rectsOverlap(r,p,gap));};
  for(const c of candidates){if(fits(c))return c;}
  // Iterative vertical step search (up first, then down) so dense clusters still separate cleanly.
  for(let step=1;step<=18;step++){
   const up=baseY-step*12;if(fits(up))return up;
   const down=baseY+step*12;if(fits(down))return down;
  }
  return Math.max(minY,Math.min(maxY,baseY));
 };
 let markup='';
 for(const item of items){
  const maxHalf=item.w/2+10;
  item.x=Math.max(maxHalf,Math.min(innerWidth-maxHalf,item.x));
  item.y=resolveY(item,item.y);
  const r=labelRect(item);
  placed.push(r);
  if(item.id.startsWith('worker:'))workerById.set(item.id.slice(7),{x:item.x,y:item.y,w:item.w,h:item.h});
  markup+=item.render(item.x,item.y);
 }
 let whisper=getStudioWhispers(engine.state)[0];
 if(!whisper&&!marker){
  const expressive=engine.state.workers.find(w=>!w.founder&&(w.warningDays>0||w.morale<=42||w.morale>=76||engine.state.policy==='crunch'||engine.state.policy==='craft'))??engine.state.workers.find(w=>w.founder&&(w.fatigue>=75||engine.state.life.alumni.length>0));
  if(expressive){const voice=studioWorkerVoice(engine.state,expressive.id);if(voice.tone!=='steady')whisper={workerId:expressive.id,text:voice.whisper};}
 }
 const speaker=whisper&&workerById.get(whisper.workerId);
 if(speaker&&whisper&&!marker){
  const ww=Math.min(compact?155:205,Math.max(115,Math.min(whisper.text.length,30)*6.2+28));
  const wh=whisper.text.length>(compact?24:30)?56:38;
  const wx=Math.max(ww/2+10,Math.min(innerWidth-ww/2-10,speaker.x));
  const whisperItem:FloorLabelItem={
   id:'whisper',x:wx,y:speaker.y+8,w:ww,h:wh,anchor:'top',priority:1,
   render:(x,y)=>`<div class="studio-whisper" style="left:${Math.round(x)}px;top:${Math.round(y)}px"><q>${esc(whisper!.text)}</q></div>`
  };
  const speakerTop=speaker.y-speaker.h-wh-gap;
  const belowY=speaker.y+8;
  const tryRect=(y:number)=>labelRect({...whisperItem,y});
  const ok=(y:number)=>{const r=tryRect(y);return r.top>=minTop&&r.bottom<=maxBottom&&placed.every(p=>!rectsOverlap(r,p,gap));};
  whisperItem.y=ok(belowY)?belowY:ok(speakerTop)?speakerTop:resolveY(whisperItem,belowY);
  markup+=whisperItem.render(whisperItem.x,whisperItem.y);
 }
 if(markup!==lastWorkerMarkup){lastWorkerMarkup=markup;labels.innerHTML=markup;}
}
function updateSound(){
 const s=engine.state,working=s.workers.filter(worker=>worker.projectId&&!worker.onBreak&&!studioStoryBusy(s,worker.id)&&!s.life.sessions.some(session=>session.workerIds.includes(worker.id))&&s.projects.some(project=>project.id===worker.projectId&&project.status==='active'&&(!project.production||project.production.change?.status!=='pending'&&project.production.stages.some(stage=>stage.status==='working')))).length;
 sound.update({minute:s.minute,day:s.day,weather:scene.getAtmosphere().weather,working,inConversation:!!focusedStoryId||!!getActiveStudioMoment(s),paused:!started||document.hidden||paused||!!activeBuild||s.phase!=='playing'||modalOpen&&!focusedStoryId});
}
document.addEventListener('visibilitychange',()=>{if(scene)updateSound();});
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='j'&&!modalOpen&&!activeBuild&&started&&!(e.target instanceof HTMLInputElement)&&!(e.target instanceof HTMLSelectElement))showChronicle();});
function frame(now:number){
 const dt=Math.min(.1,Math.max(0,(now-lastFrame)/1000));lastFrame=now;visualTime+=dt;
 if(started&&!paused&&!modalOpen&&!activeBuild&&engine.state.phase==='playing'&&!document.hidden)engine.tick(dt*4*speed);
 scene.update(dt,visualTime,speed);scene.render();hudClock+=dt;saveClock+=dt;
 if(hudClock>.3){hudClock=0;syncView();updateWorkerLabels();updateSound();if(started&&engine.state.phase!=='playing')checkPhase();}
 if(saveClock>4){saveClock=0;if(started)save();}
 requestAnimationFrame(frame);
}
try{scene=new StudioScene(canvas);renderShell();syncView();if(!started)showIntro();else checkPhase();requestAnimationFrame(frame);}catch(error){app.innerHTML=`<div class="studio-boot-error"><h1>The studio could not open.</h1><p>Please reload to try again. Your saved game has not been replaced.</p><a href="/">Return to Office Hours</a></div>`;console.error(error);}
