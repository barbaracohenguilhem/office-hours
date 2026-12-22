import {SHARED_UI,nextGameSpeed,GAME_MODES} from './game-modes';
import {mountModeChooser,modeGuide} from './game-mode-ui';
import {studioVault,lastSaved,parseGame} from './save-vault';
import {mountSaveUI} from './save-ui';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/libre-caslon-display/400.css';
import './studio.css';
import './studio-living.css';
import { StudioEngine } from './studio-engine';
import { StudioDraftSession } from './studio-draft';
import { StudioScene } from './studio-scene';
import { renderStudioPanel } from './studio-panels';
import { mountFloorWorkbench } from './floor-workbench';
import { getStudioStoryViews, getActiveStudioMoment, getStudioWhispers, studioStoryBusy } from './studio-stories';
import { renderStudioStory, renderStudioChronicle } from './studio-stories-ui';
import { StudioSound } from './studio-sound';
import { srOnly } from './a11y-ui';
import './studio-stories-ui.css';
import type { StudioAction,StudioFurnitureKind,StudioProject,StudioResult,StudioSnapshot } from './studio-contract';

const $=<T extends HTMLElement=HTMLElement>(selector:string,root:ParentNode=document)=>root.querySelector<T>(selector)!;
const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const money=(value:number)=>`${value<0?'−':''}$${Math.abs(Math.round(value)).toLocaleString('en-US')}`;
const app=$('#studio-app'),modal=$('#studio-modal'),labels=$('#studio-labels'),canvas=$<HTMLCanvasElement>('#studio-world');
let restored:unknown=null, storageOK=true;
try{const raw=studioVault.read();if(raw)restored=JSON.parse(raw);}catch{storageOK=false;}
let engine=new StudioEngine(restored);
let scene:StudioScene;
let started=!!restored,paused=false,speed=1,modalOpen=false,modalClosable=true;
let saveCleanup:(()=>void)|null=null;
let previousFocus:HTMLElement|null=null,panelCleanup:(()=>void)|null=null,workbenchCleanup:(()=>void)|null=null;
let currentPanel:Panel|null=null,selectedFurniture:string|undefined;
let visualTime=0,lastFrame=performance.now(),hudClock=0,saveClock=0,lastPhase=engine.state.phase;
let seenLogs=new Set(engine.state.logs.map(log=>log.id));
type DraftTool =
 | {mode:'place';kind:StudioFurnitureKind;col:number;row:number;rotation:0|1}
 | {mode:'move';id:string;kind:StudioFurnitureKind;col:number;row:number;rotation:0|1}
 | {mode:'select';selectedId:string|null};
let draft:StudioDraftSession|null=null;
let draftTool:DraftTool|null=null;
let pointerDown:{x:number;y:number}|null=null;
let guideDismissed=!!restored;
let lastWorkerMarkup='';
let pulsePanel:'projects'|'team'|'market'='team';
let pulseTab:string|undefined;
const sound=new StudioSound();
let focusedStoryId:string|null=null, seenStoryIds=new Set<string>();
type Panel='projects'|'team'|'market'|'ledger'|'help'|'build'|'furniture';
const panelTitles:Record<Panel,string>={projects:'Work in progress',team:'Your people',market:'Win the next client',ledger:'Keep the doors open',help:SHARED_UI.help,build:'Make room for ambition',furniture:'This part of the studio'};
const paths:Record<string,string>={build:'M3 3h18v18H3zM3 9h18M9 3v18M15 9v12M9 15h12',work:'M4 6h16v15H4zM8 6V3h8v3M8 11h8M8 15h5',team:'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M1 21v-3a7 7 0 0 1 14 0v3M18 4a4 4 0 0 1 0 8M19 15a6 6 0 0 1 4 6',market:'M3 12L12 3l9 9-9 9zM9 12h6M12 9v6',ledger:'M4 3h16v18H4zM8 7h8M8 11h8M8 15h3M8 18h6',close:'M6 6l12 12M18 6L6 18',back:'M15 4l-8 8 8 8',rotate:'M3 9a9 9 0 1 1 0 7M3 2v7h7',play:'M8 4l12 8-12 8z',pause:'M8 4v16M16 4v16',help:'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 4M12 18h.01',sun:'M12 3v2M12 19v2M3 12h2M19 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'};
const icon=(id:string)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[id]?`<path d="${paths[id]}"/>`:''}</svg>`;
paths.story='M4 4h6l2 2 2-2h6v16h-6l-2 2-2-2H4zM12 6v16M7 9h2M15 9h2M7 13h2M15 13h2';
paths.sound='M4 9h4l5-4v14l-5-4H4zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14';

function save(){storageOK=studioVault.write(engine.save()).ok;}
function notify(title:string,message:string,bad=false){const toast=document.createElement('div');toast.className=`studio-toast game-feedback ${bad?'bad':''}`;toast.innerHTML=`<small class="feedback-label">${bad?'NEEDS ATTENTION':'UPDATE'}</small><strong>${esc(title)}</strong><span>${esc(message)}</span>`;$('#studio-toasts').append(toast);setTimeout(()=>toast.remove(),6500);while($('#studio-toasts').children.length>3)$('#studio-toasts').firstElementChild?.remove();}
function receive(result:StudioResult){for(const log of engine.state.logs)seenLogs.add(log.id);notify(result.title,result.message,!result.ok);save();syncView();if(engine.state.phase!=='playing')checkPhase();}
function resultAction(action:StudioAction){
 if(action.type==='dismiss'){const person=engine.state.workers.find(w=>w.id===action.id);if(!person)return;confirmAction(`Let ${person.name} go?`,`Pay ${money(person.salary)} severance. Team morale falls by 4; reassign their unfinished work.`,()=>applyAction(action),'Confirm dismissal');return;}
 if(action.type==='sell'){const item=engine.state.furniture.find(f=>f.id===action.id);if(!item)return;const cat=engine.getSnapshot().catalog.find(c=>c.kind===item.kind);const price=cat?.price??0,credit=Math.round(price*.6),loss=price-credit;confirmAction(`Sell ${cat?.name??item.kind}?`,`Selling recovers ${money(credit)} (60% resale credit) with a ${money(loss)} (40%) net loss.`,()=>applyAction(action),'Confirm sale');return;}
 applyAction(action);
}
function applyAction(action:StudioAction){const result=engine.act(action);receive(result);if(result.ok&&['train','bond-session','client-care','stage-review'].includes(action.type)){closeModal();return;}if(modalOpen&&currentPanel&&engine.state.phase==='playing')showPanel(currentPanel,selectedFurniture);}
function showStudioSaves(){
 if(draft?.isDirty()){requestExitDraft(()=>showStudioSaves());return;}
 const wasStarted=started;if(started&&!draft)save();
 const body=openModal('Keep your studio safe.','SAVES & RECOVERY');
 saveCleanup=mountSaveUI(body,studioVault,()=>started?engine.save():null,value=>new StudioEngine(value).save(),raw=>{forceClose();engine=new StudioEngine(parseGame(raw,'studio'));restored=engine.state;started=true;lastPhase=engine.state.phase;seenLogs=new Set(engine.state.logs.map(l=>l.id));guideDismissed=true;syncView();checkPhase();notify('Studio restored','The previous readable studio is in Saves & recovery.');});
 if(!wasStarted){const close=$('.studio-close',modal);if(close)close.onclick=()=>{forceClose();showIntro();};}
}
function renderShell(){
 app.innerHTML=`<header class="studio-header"><button class="studio-back" id="studio-mode-switch" aria-label="Two ways to play">${icon('back')}</button><div class="studio-brand"><span>OFFICE HOURS</span><strong>Independent.</strong></div><div class="studio-day"><span id="studio-day">DAY 01 / 20</span><strong id="studio-time">09:00</strong></div><div class="studio-clock-controls"><button id="studio-pause" aria-label="Pause game">${icon('pause')}</button><button id="studio-speed" aria-label="1× · Change game speed">1×</button></div><button class="studio-cash" id="studio-cash-button"><small>CASH AVAILABLE</small><strong id="studio-cash">$1,400</strong><span id="studio-burn"></span>${srOnly(' · Open studio finances')}</button></header>
 <div class="studio-objective"><span class="studio-kicker" id="studio-objective-kicker">YOUR FIRST CLIENT</span><button id="studio-objective">Deliver a project. Build a reputation.</button><div class="studio-mini-progress"><i id="studio-goal-fill"></i></div><button id="studio-pulse" class="studio-pulse" hidden></button></div>
 <button class="studio-alert" id="studio-incident" hidden><span>YOUR CALL</span><strong></strong><small></small></button>
 <div class="studio-camera" role="group" aria-label="View controls"><button id="studio-rotate" aria-label="Rotate studio camera">${icon('rotate')}</button><button id="studio-zoom-in" aria-label="Zoom studio in">+</button><button id="studio-zoom-out" aria-label="Zoom studio out">−</button><button id="studio-view-reset" aria-label="Reset studio view">⌖</button></div>
 <div class="studio-guide" id="studio-guide"><button id="studio-dismiss-guide" aria-label="Dismiss first-day tip">${icon('close')}</button><span class="studio-kicker">THE FIRST MOVE</span><strong>You have a desk. Now make it a business.</strong><p>Your founder is working on the first client brief. Hire help or take a hands-on session to finish sooner.</p><button id="studio-guide-projects">Open the first project ${icon('work')}</button></div>
 <div id="studio-build-dock" hidden></div><div class="studio-floor-caption"><span id="studio-name"></span><small id="studio-capacity"></small></div>
 <nav class="studio-nav" aria-label="Studio management"><button data-panel="projects">${icon('work')}<span>Projects</span><i id="studio-project-count">1</i></button><button data-panel="team">${icon('team')}<span>People</span></button><button data-panel="market">${icon('market')}<span>Clients</span></button><button data-panel="build">${icon('build')}<span>Build</span></button><button data-panel="ledger">${icon('ledger')}<span>Finances</span></button><button id="studio-end-day">${icon('sun')}<span>Clock out</span></button></nav>
 <footer class="studio-footer"><button id="studio-help">How to play</button><button id="studio-modes">Two ways to play</button><button id="studio-saves">Saves & recovery</button><span id="studio-save-label">Not saved yet</span></footer>`;
 $('#studio-pause').onclick=()=>togglePause();$('#studio-speed').onclick=()=>{speed=nextGameSpeed(speed);syncView();};
 $('#studio-cash-button').onclick=()=>showPanel('ledger');$('#studio-objective').onclick=()=>showPanel(engine.getSnapshot().activeProjects.length?'projects':'market');$('#studio-pulse').onclick=()=>showPanel(pulsePanel,undefined,pulseTab);$('#studio-incident').onclick=showIncident;
 $('#studio-rotate').onclick=()=>scene.rotate(Math.PI/4);$('#studio-zoom-in').onclick=()=>scene.zoom(.12);$('#studio-zoom-out').onclick=()=>scene.zoom(-.12);$('#studio-view-reset').onclick=()=>scene.resetCamera();
 $('#studio-guide-projects').onclick=()=>{guideDismissed=true;syncView();showPanel('projects');};$('#studio-dismiss-guide').onclick=()=>{guideDismissed=true;syncView();};
 app.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(b=>b.onclick=()=>showPanel(b.dataset.panel as Panel));
 $('#studio-mode-switch').onclick=showStudioModes;$('#studio-modes').onclick=showStudioModes;$('#studio-saves').onclick=showStudioSaves;$('#studio-help').onclick=()=>showPanel('help');$('#studio-end-day').onclick=()=>confirmEndDay();
 const living=document.createElement('div');living.className='studio-living-controls';living.innerHTML=`<button id="studio-chronicle">${icon('story')}<span>Journal</span><i hidden></i></button><button id="studio-sound" aria-label="Turn studio sound on" aria-pressed="false">${icon('sound')}</button>`;app.append(living);
 const atmosphere=document.createElement('div');atmosphere.className='studio-atmosphere';atmosphere.id='studio-atmosphere';app.append(atmosphere);
 const invitation=document.createElement('button');invitation.className='studio-story-invitation';invitation.id='studio-story-invitation';invitation.hidden=true;app.append(invitation);
 const mobile=document.createElement('nav');mobile.className='studio-mobile-bar';mobile.setAttribute('aria-label','Your next step');mobile.innerHTML='<button class="game-action" id="studio-mobile-next"></button><button class="game-action is-secondary" id="studio-mobile-more">More</button>';app.append(mobile);$('#studio-mobile-next').onclick=()=>studioNextAction().run();$('#studio-mobile-more').onclick=showStudioMore;
 $('#studio-chronicle').onclick=showChronicle;$('#studio-story-invitation').onclick=()=>{const next=getActiveStudioMoment(engine.state)||getStudioStoryViews(engine.state).find(view=>view.status==='decision');if(next)showStory(next.id);};
 $('#studio-sound').onclick=async()=>{await sound.toggle();const button=$('#studio-sound');button.setAttribute('aria-pressed',String(sound.enabled));button.setAttribute('aria-label',sound.enabled?'Turn studio sound off':'Turn studio sound on');};
}
function getDisplaySnapshot():StudioSnapshot{
 const snap=engine.getSnapshot();
 if(!draft)return snap;
 const summary=draft.getSummary(snap);
 return {...snap,state:{...snap.state,furniture:draft.furniture,cash:summary.projectedCash},capacity:draft.furniture.filter(f=>f.kind==='desk').length};
}
function syncView(){
 const snap=getDisplaySnapshot(),s=snap.state;scene.sync(snap);
 const minutes=Math.floor(s.minute),hour=9+Math.floor(minutes/60);$('#studio-time').textContent=`${String(hour).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
 $('#studio-day').textContent=`DAY ${String(s.day).padStart(2,'0')}${s.wonCelebrated?' / OPEN ENDED':' / 20'}`;
 $('#studio-speed').textContent=`${speed}×`;$('#studio-speed').setAttribute('aria-label',`${speed}× · Change game speed`);const pauseIcon=paused?'play':'pause',pauseButton=$('#studio-pause');if(pauseButton.dataset.icon!==pauseIcon){pauseButton.dataset.icon=pauseIcon;pauseButton.innerHTML=icon(pauseIcon);}pauseButton.setAttribute('aria-label',paused?'Resume game':'Pause game');
 $('#studio-cash').textContent=money(s.cash);$('#studio-cash-button').classList.toggle('danger',s.cash<snap.dailyBurn);$('#studio-burn').textContent=draft?'Projected in draft':`${money(snap.dailyBurn)} / day`;
 $('#studio-name').textContent=s.name;$('#studio-capacity').textContent=`${s.workers.length} ${s.workers.length===1?'person':'people'} · ${snap.capacity} desks · reputation ${Math.round(s.reputation)}`;
 $('#studio-project-count').textContent=String(snap.activeProjects.length);
 const held=snap.activeProjects.find(p=>p.production?.change?.status==='pending'||p.production?.stages.some(stage=>stage.status==='approval'));
 const ready=snap.activeProjects.find(p=>p.status==='review'),project=held||ready||snap.activeProjects[0];
 const stage=project?.production?.stages.find(stage=>stage.status!=='signed');
 $('#studio-objective-kicker').textContent=held?'PRODUCTION NEEDS YOUR CALL':ready?'READY FOR DELIVERY':project?'ON THE FLOOR':'YOUR NEXT MOVE';
 $('#studio-objective').textContent=project?`${project.production?.change?.status==='pending'?'Scope decision':stage?.status==='approval'?'Review '+stage.title:stage?.title||project.brief.title} · ${Math.min(100,Math.floor(project.workDone/project.workTotal*100))}%`:'Find a client who fits your team';
 $('#studio-mobile-next').textContent=studioNextAction().label;
 $('#studio-goal-fill').style.width=`${Math.min(100,project?project.workDone/project.workTotal*100:0)}%`;
 const incident=$('#studio-incident');incident.hidden=!s.incident;if(s.incident){$('strong',incident).textContent=s.incident.title;$('small',incident).textContent='A decision is waiting';}
 $('#studio-guide').hidden=guideDismissed||!!draft||modalOpen||!started;
 $('#studio-save-label').textContent=draft?'Draft active (autosave paused)':lastSaved({...studioVault.info(),ok:storageOK&&studioVault.info().ok});
 document.body.classList.toggle('studio-is-paused',paused);document.body.classList.toggle('studio-is-building',!!draft);
 for(const log of [...s.logs].reverse()){if(!seenLogs.has(log.id)){seenLogs.add(log.id);if(started)notify(log.title,log.text,log.kind==='bad');}}
 const pulse=$('#studio-pulse'),session=s.life?.sessions[0],returning=s.briefs.find(b=>b.returning),flagship=s.briefs.find(b=>b.flagship);
 const request=s.careers?.find(c=>s.workers.some(w=>w.id===c.workerId)&&c.request&&['open','promised'].includes(c.request.status));
 pulse.hidden=!session&&!request&&!returning&&!flagship;pulseTab=undefined;
 if(session){const names=session.workerIds.map(id=>s.workers.find(w=>w.id===id)?.name).filter(Boolean).join(' & ');const activity=session.kind==='training'?'Skill practice':session.kind==='mediation'?'Working things out':session.kind==='project-review'?'Client review':'Client check-in';pulsePanel=session.kind==='project-review'?'projects':session.kind==='client-care'?'market':'team';pulse.textContent=`${activity} · ${names} · ${Math.max(0,Math.ceil(session.ends-((s.day-1)*480+s.minute)))} min${paused?' · paused':''}`;}
 else if(request){pulsePanel='team';pulseTab='ambitions';pulse.textContent=`${s.workers.find(w=>w.id===request.workerId)?.name}: ${request.request!.status==='promised'?'promise due':'wants to talk'} · day ${request.request!.dueDay}`;}
 else if(returning){pulsePanel='market';pulse.textContent=`${returning.client} invited you back`;}
 else if(flagship){pulsePanel='market';pulse.textContent='A major commission is on the market';}
 syncStories();
 if(draft)renderBuildDock();
}
function syncStories(){
 const views=getStudioStoryViews(engine.state),decisions=views.filter(view=>view.status==='decision');
 const badge=$('#studio-chronicle i');if(badge){badge.hidden=!decisions.length;badge.textContent=String(decisions.length);}
 const moment=getActiveStudioMoment(engine.state)||decisions[0],invitation=$('#studio-story-invitation');
 if(invitation){invitation.hidden=!moment||modalOpen||!!draft||!started||engine.state.phase!=='playing';if(moment){const signature=moment.id+moment.chapter;if(invitation.dataset.story!==signature){invitation.dataset.story=signature;invitation.innerHTML=`<small>A STORY ON THE FLOOR</small><strong>${esc(moment.title)}</strong><span>${esc(moment.chapter)} · Focus on the conversation</span>`;}if(!seenStoryIds.has(signature)){seenStoryIds.add(signature);if(started)sound.cue('turning-point');}}}
 document.body.classList.toggle('studio-has-story',!!moment&&started&&engine.state.phase==='playing');
 const atmosphere=scene.getAtmosphere();$('#studio-atmosphere').textContent=atmosphere.label;
 document.body.dataset.studioPeriod=atmosphere.period;document.body.dataset.studioWeather=atmosphere.weather;
}
function showChronicle(){
 if(!started)return;
 if(draft?.isDirty()){requestExitDraft(()=>showChronicle());return;}
 const body=openModal('The studio remembers.','PEOPLE / WORK / CONSEQUENCES',true,true);
 panelCleanup=renderStudioChronicle(body,engine.state,id=>showStory(id));
}
function showStory(id:string){
 const view=getStudioStoryViews(engine.state).find(item=>item.id===id);if(!view)return;
 const body=openModal(view.title,'A STORY ON THE FLOOR',true);focusedStoryId=id;document.body.classList.add('studio-story-open');scene.focusStory(view);
 panelCleanup=renderStudioStory(body,view,choiceId=>{
   const result=engine.act({type:'story-choice',storyId:id,choiceId});
   if(result.ok){sound.cue('choice');receive(result);closeModal();}else{receive(result);showStory(id);}
 },closeModal);
}
function togglePause(){if(modalOpen||draft||engine.state.phase!=='playing'||!started)return;showStudioPause();}
function showStudioModes(){
 if(draft?.isDirty()){requestExitDraft(()=>showStudioModes());return;}
 const body=openModal(SHARED_UI.modes,'OFFICE HOURS',true,true);
 mountModeChooser(body,'studio',{beforeSwitch:()=>{if(!started)return true;save();return storageOK;},onBack:closeModal,onSaves:showStudioSaves});
}
function studioNextAction(){
 if(engine.state.incident)return {label:engine.state.incident.title,run:showIncident};
 const moment=getActiveStudioMoment(engine.state)||getStudioStoryViews(engine.state).find(view=>view.status==='decision');
 if(moment)return {label:moment.title,run:()=>showStory(moment.id)};
 const project=engine.getSnapshot().activeProjects[0];
 if(project)return {label:project.status==='review'?'Review the client work':'Continue the client work',run:()=>showPanel('projects')};
 return {label:'Find the next client',run:()=>showPanel('market')};
}
function showStudioMore(){
 const body=openModal('Your day, at your pace.','MORE');body.innerHTML='<div class="game-pause-actions"></div>';
 const actions:[string,()=>void][]=[[SHARED_UI.projects,()=>showPanel('projects')],[SHARED_UI.people,()=>showPanel('team')],['Clients',()=>showPanel('market')],['Build',()=>showPanel('build')],['Finances',()=>showPanel('ledger')],[SHARED_UI.journal,showChronicle],['Camera tools',showStudioCamera],[SHARED_UI.saves,showStudioSaves],[SHARED_UI.modes,showStudioModes],[SHARED_UI.help,()=>showPanel('help')],[SHARED_UI.clockOut,confirmEndDay],['Pause & settings',showStudioPause]];
 for(const [label,run] of actions){const button=document.createElement('button');button.className='game-action is-secondary';button.textContent=label;button.onclick=()=>{closeModal();run();};$('.game-pause-actions',body).append(button);}
}
function showStudioCamera(){
 const body=openModal('A different angle.','CAMERA');body.innerHTML='<div class="game-pause-actions"></div>';
 for(const [label,run] of [['Rotate left',()=>scene.rotate(Math.PI/4)],['Zoom in',()=>scene.zoom(.12)],['Zoom out',()=>scene.zoom(-.12)],['Reset view',()=>scene.resetCamera()]] as const){const b=document.createElement('button');b.className='game-action is-secondary';b.textContent=label;b.onclick=run;$('.game-pause-actions',body).append(b);}
}
function showStudioPause(){
 const body=openModal(SHARED_UI.pauseTitle,SHARED_UI.pauseLabel);
 body.innerHTML='<div class="game-pause-actions"></div>';
 const actions:[string,()=>void][]=[[SHARED_UI.resume,()=>{paused=false;closeModal();}],[SHARED_UI.modes,showStudioModes],[SHARED_UI.saves,showStudioSaves],['Save progress',()=>{save();notify(storageOK?'Story saved':'Could not save',lastSaved(studioVault.info()),!storageOK);}],[SHARED_UI.help,()=>showPanel('help')],['Sound · '+(sound.enabled?'On':'Off'),async()=>{await sound.toggle();showStudioPause();}]];
 for(const [label,run] of actions){const button=document.createElement('button');button.className='game-action'+(label===SHARED_UI.resume?'':' is-secondary');button.textContent=label;button.onclick=run;$('.game-pause-actions',body).append(button);}
}

function openModal(title:string,kicker:string,closable=true,wide=false,preserveDraft=false){
 if(saveCleanup){saveCleanup();saveCleanup=null;}
 if(!modalOpen)previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;disposePanel();if(!preserveDraft)cancelBuild();modalOpen=true;modalClosable=closable;currentPanel=null;
 app.setAttribute('inert','');canvas.setAttribute('inert','');labels.setAttribute('inert','');
 modal.innerHTML=`<div class="studio-backdrop"><section class="studio-dialog ${wide?'wide':''}" role="dialog" aria-modal="true" aria-labelledby="studio-dialog-title"><header><div><span class="studio-kicker">${esc(kicker)}</span><h1 id="studio-dialog-title">${esc(title)}</h1></div>${closable?`<button class="studio-close" aria-label="${SHARED_UI.close}">${icon('close')}</button>`:''}</header><div class="studio-dialog-content"></div><div class="studio-dialog-foot">${SHARED_UI.clock}</div></section></div>`;
 if(closable){$('.studio-close',modal).onclick=closeModal;$('.studio-backdrop',modal).onclick=e=>{if(e.target===e.currentTarget)closeModal();};}
 requestAnimationFrame(()=>modal.querySelector<HTMLElement>('button,input,select')?.focus());syncView();return $('.studio-dialog-content',modal);
}
function disposePanel(){panelCleanup?.();panelCleanup=null;workbenchCleanup?.();workbenchCleanup=null;document.body.classList.remove('studio-workbench-open','studio-story-open');if(focusedStoryId){focusedStoryId=null;scene.focusStory(null);}}
function closeModal(){if(!modalClosable)return;if(saveCleanup){saveCleanup();saveCleanup=null;}disposePanel();modal.innerHTML='';modalOpen=false;currentPanel=null;app.removeAttribute('inert');canvas.removeAttribute('inert');labels.removeAttribute('inert');if(previousFocus?.isConnected)previousFocus.focus();syncView();if(!started)queueMicrotask(()=>{if(!started&&!modalOpen)showIntro();});}
function forceClose(){modalClosable=true;closeModal();}
function showPanel(panel:Panel,furnitureId?:string,initialTab?:string){
 if(!started||engine.state.phase!=='playing'){checkPhase();return;}
 const keepDraft=panel==='build'||panel==='furniture';
 if(draft?.isDirty()&&!keepDraft){requestExitDraft(()=>showPanel(panel,furnitureId,initialTab));return;}
 selectedFurniture=furnitureId;const body=openModal(panelTitles[panel],panel==='build'?'BUILD YOUR STUDIO':'INDEPENDENT / MANAGEMENT',true,panel==='market'||panel==='team'||panel==='projects',keepDraft);currentPanel=panel;
 panelCleanup=renderStudioPanel(body,engine,panel,{onAction:resultAction,onRefresh:()=>showPanel(panel,furnitureId),onBuild:beginBuild,onMove:beginMove,onManual:openManual,onClose:closeModal,getSnapshot:getDisplaySnapshot,isDraftActive:()=>!!draft,isBaselineFurniture:id=>draft?draft.isBaseline(id):true,onRemoveDraft:id=>{closeModal();removeDraftItem(id);},selectedFurnitureId:furnitureId,initialTab});
 if(panel==='help')body.insertAdjacentHTML('afterbegin',modeGuide('studio'));
}
function confirmAction(title:string,message:string,action:()=>void,label='Confirm',preserveDraft=false){
 const body=openModal(title,'YOUR DECISION',true,false,preserveDraft);body.innerHTML=`<p class="studio-intro">${esc(message)}</p><div class="studio-action-row"><button class="studio-secondary" id="studio-confirm-no">${SHARED_UI.cancel}</button><button class="studio-primary" id="studio-confirm-yes">${esc(label)}</button></div>`;
 $('#studio-confirm-no').onclick=closeModal;$('#studio-confirm-yes').onclick=()=>{closeModal();action();};
}
function confirmEndDay(){
 if(engine.state.phase!=='playing')return;
 const held=engine.getSnapshot().activeProjects.filter(project=>project.production?.change?.status==='pending'||project.production?.stages.some(stage=>stage.status==='approval')&&!engine.state.life.sessions.some(session=>session.projectId===project.id));
 const due=engine.state.careers?.filter(career=>engine.state.workers.some(worker=>worker.id===career.workerId)&&career.request&&['open','promised'].includes(career.request.status)&&career.request.dueDay<=engine.state.day)??[];
 let message=held.length?`${held.length} commission${held.length===1?' is':'s are'} waiting for your decision and cannot progress. Other work continues until 17:00.`:'Your team keeps working until 17:00.';
 if(due.length)message+=` ${due.length} staff commitment${due.length===1?' reaches its':'s reach their'} deadline at closing.`;
 const stories=getStudioStoryViews(engine.state).filter(view=>view.status==='decision'&&view.dueAt<=engine.state.day*480);if(stories.length)message+=` ${stories.length} story decision${stories.length===1?' is':'s are'} due today. Open Journal if you want to respond first.`;
 message+=' Project deadlines and unresolved situations still apply, then wages and rent are paid.';
 confirmAction('Clock out for today?',message,()=>{engine.tick(Math.max(0,480-engine.state.minute));save();syncView();checkPhase();},SHARED_UI.clockOut);
}
function showIntro(){
 const body=openModal('A studio of your own.','OFFICE HOURS / INDEPENDENT',false);
 body.innerHTML=`<p class="studio-intro">${GAME_MODES.studio.goal}</p><label class="studio-name-field">STUDIO NAME<input id="new-studio-name" maxlength="28" value="Second Floor Studio" autocomplete="off"></label><div class="studio-intro-goal"><strong>THE CHALLENGE</strong><span>Deliver 8 projects · Earn $8,000 · Reach 65 reputation</span></div><p class="studio-intro-detail">Lead a commission from discovery to launch. Review the work, negotiate scope and earn each payment. Your people have ambitions of their own—and remember what you promised.</p><button class="studio-primary full" id="begin-studio">Unlock the front door</button><button class="studio-secondary full" id="intro-saves">Saves & recovery</button><button class="studio-secondary full" id="intro-modes">Two ways to play</button>`;
 body.insertAdjacentHTML('afterbegin','<p class="game-eyebrow">'+GAME_MODES.studio.role+' Separate save from Office life.</p>');
 $('#intro-saves').onclick=showStudioSaves;$('#intro-modes').onclick=showStudioModes;
 if(studioVault.hasPrimary()){const warning=document.createElement('p');warning.className='save-warning';warning.textContent='An unreadable studio save exists. Check Saves & recovery before replacing it.';body.prepend(warning);}
 $('#begin-studio').onclick=()=>{if(studioVault.hasPrimary()){const name=$<HTMLInputElement>('#new-studio-name').value;confirmAction('Replace the local studio?','Check Saves & recovery first if you want to recover the existing studio. This replaces the active studio only.',()=>beginNewStudio(name),'Replace studio');return;}beginNewStudio($<HTMLInputElement>('#new-studio-name').value);};
}
function beginNewStudio(input:string){const name=input.trim()||'Second Floor Studio',candidate=new StudioEngine(undefined,name),previous=studioVault.read(),stored=studioVault.write(candidate.save(),{protect:true});if(previous&&!stored.ok){notify('Could not protect the previous studio',stored.error||'Export it before replacing it.',true);showIntro();return;}engine=candidate;seenLogs=new Set(engine.state.logs.map(log=>log.id));started=true;lastPhase=engine.state.phase;forceClose();save();syncView();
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
 body.innerHTML=`<p class="studio-intro">${won?'Clients know your name. The work paid for the people, the space and another tomorrow. Your studio can keep growing.':esc(s.logs[0]?.text||'This run could not meet its commitments. Start again with what you learned about cash, capacity and deadlines.')}</p><div class="studio-ending-grid"><div><strong>${s.delivered}</strong><span>Projects delivered</span></div><div><strong>${money(s.revenue)}</strong><span>Revenue earned</span></div><div><strong>${Math.round(s.reputation)}</strong><span>Reputation</span></div></div>${won?'<button class="studio-primary full" id="studio-keep-going">Keep running the studio</button>':''}<button class="studio-secondary full" id="studio-new-run">Start a new studio</button><button class="studio-secondary full" id="intro-saves">Saves & recovery</button><button class="studio-secondary full" id="intro-modes">Two ways to play</button>`;
 $('#intro-saves').onclick=showStudioSaves;$('#intro-modes').onclick=showStudioModes;
 if(won)$('#studio-keep-going').onclick=()=>{const r=engine.act({type:'continue'});forceClose();receive(r);};
 $('#studio-new-run').onclick=()=>{engine=new StudioEngine();started=false;guideDismissed=false;seenLogs=new Set();forceClose();showIntro();};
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
function ensureDraft():StudioDraftSession{
 if(!draft){draft=new StudioDraftSession(engine.state.furniture);scene.setBuildMode(true);guideDismissed=true;}
 return draft;
}
function findOpenTile(session:StudioDraftSession,kind:StudioFurnitureKind,rotation:0|1,ignoreId?:string,near?:{col:number;row:number}):{col:number;row:number}{
 const snap=engine.getSnapshot(),expansion=snap.state.expansion;
 let best:{col:number;row:number}|null=null,bestDist=Infinity;
 for(let row=0;row<snap.rows;row++)for(let col=0;col<snap.cols;col++){
  if(session.canPlace(kind,col,row,rotation,expansion,ignoreId).ok){
   if(!near)return{col,row};
   const dist=Math.abs(col-near.col)+Math.abs(row-near.row);
   if(dist<bestDist){bestDist=dist;best={col,row};}
  }
 }
 return best??near??{col:0,row:0};
}
function beginBuild(kind:StudioFurnitureKind){
 if(modalOpen)closeModal();
 const session=ensureDraft();
 const pos=findOpenTile(session,kind,0);
 draftTool={mode:'place',kind,col:pos.col,row:pos.row,rotation:0};
 scene.setSelection(null);syncView();updateGhost();$('#studio-build-confirm')?.focus();
}
function beginMove(id:string){
 if(modalOpen)closeModal();
 const session=ensureDraft();
 const furniture=session.furniture.find(item=>item.id===id);if(!furniture)return;
 draftTool={mode:'move',id,kind:furniture.kind,col:furniture.col,row:furniture.row,rotation:furniture.rotation};
 scene.setSelection(id);syncView();updateGhost();$('#studio-build-confirm')?.focus();
}
function selectDraftItem(id:string){
 if(!draft)return;
 const furniture=draft.furniture.find(item=>item.id===id);if(!furniture)return;
 draftTool={mode:'select',selectedId:id};
 scene.clearGhost();scene.setSelection(id);syncView();
}
function removeDraftItem(id:string){
 if(!draft)return;
 const removed=draft.remove(id);if(!removed.ok)return;
 if((draftTool?.mode==='move'&&draftTool.id===id)||(draftTool?.mode==='select'&&draftTool.selectedId===id)){
  draftTool={mode:'select',selectedId:null};scene.clearGhost();scene.setSelection(null);
 }
 syncView();
}
function reconcileToolAfterHistory(){
 if(!draft||!draftTool)return;
 const tool=draftTool;
 if(tool.mode==='move'){
  const item=draft.furniture.find(f=>f.id===tool.id);
  if(item){draftTool={...tool,col:item.col,row:item.row,rotation:item.rotation};scene.setSelection(item.id);}
  else{draftTool={mode:'select',selectedId:null};scene.clearGhost();scene.setSelection(null);}
 }else if(tool.mode==='select'&&tool.selectedId){
  if(!draft.furniture.some(f=>f.id===tool.selectedId)){draftTool={mode:'select',selectedId:null};scene.setSelection(null);}
 }
}
function undoDraft(){if(!draft||!draft.undo())return;reconcileToolAfterHistory();syncView();}
function redoDraft(){if(!draft||!draft.redo())return;reconcileToolAfterHistory();syncView();}
function cancelBuild(){
 if(!draft)return;
 draft=null;draftTool=null;scene.clearGhost();scene.setBuildMode(false);scene.setSelection(null);
 const dock=$('#studio-build-dock');if(dock){dock.hidden=true;dock.innerHTML='';dock.dataset.signature='';}
 document.body.classList.remove('studio-is-building');
}
function revertDraft(){cancelBuild();syncView();}
function requestExitDraft(onContinue?:()=>void){
 if(!draft){onContinue?.();return;}
 if(!draft.isDirty()){revertDraft();onContinue?.();return;}
 confirmAction('Unsaved layout changes','You have unsaved draft changes in Build Mode. Revert all draft changes to leave, or cancel to keep editing and apply your layout.',()=>{revertDraft();onContinue?.();},'Revert & leave',true);
}
function requestApplyDraft(){
 if(!draft)return;
 const snap=engine.getSnapshot(),summary=draft.getSummary(snap);
 if(!summary.validation.ok){notify('Cannot apply layout',summary.validation.reason,true);return;}
 if(!summary.isDirty){revertDraft();return;}
 if(summary.soldBaseline.length>0){
  const names=summary.soldBaseline.map(f=>snap.catalog.find(c=>c.kind===f.kind)?.name??f.kind).join(', ');
  const netLine=summary.netCost>0?`Net cash spent: ${money(summary.netCost)}.`:summary.netCost<0?`Net cash credited: +${money(-summary.netCost)}.`:'Net cash change: $0.';
  confirmAction('Apply layout and sell items?',`This layout sells ${summary.soldBaseline.length} pre-existing item${summary.soldBaseline.length===1?'':'s'} (${names}): ${money(summary.soldCredit)} resale credit (60%) and ${money(summary.soldLoss)} resale loss (40%). ${netLine}`,()=>commitDraftLayout(),'Apply layout',true);
  return;
 }
 commitDraftLayout();
}
function commitDraftLayout(){
 if(!draft)return;
 const result=engine.act({type:'apply-layout',furniture:draft.furniture});
 if(result.ok){cancelBuild();guideDismissed=true;receive(result);}
 else{notify(result.title,result.message,true);syncView();}
}
function updateGhost(){
 if(!draft||!draftTool)return;
 const snap=engine.getSnapshot(),summary=draft.getSummary(snap);
 const note=$('#studio-build-note'),confirmBtn=$<HTMLButtonElement>('#studio-build-confirm');
 if(draftTool.mode==='place'||draftTool.mode==='move'){
  const t=draftTool,ignoreId=t.mode==='move'?t.id:undefined;
  const valid=draft.canPlace(t.kind,t.col,t.row,t.rotation,snap.state.expansion,ignoreId);
  scene.setGhost(t.kind,t.col,t.row,t.rotation,valid.ok);
  if(confirmBtn)confirmBtn.disabled=!valid.ok;
  if(note){
   const price=snap.catalog.find(item=>item.kind===t.kind)?.price||0;
   note.textContent=valid.ok?`Tile ${t.col+1}, ${t.row+1} · ${t.mode==='move'?'Moving item':'Draft cost '+money(price)}`:valid.reason;
  }
 }else{
  scene.clearGhost();
  if(note){
   const selectedId=draftTool.selectedId;
   const item=selectedId?draft.furniture.find(f=>f.id===selectedId):null;
   if(item){
    const cat=snap.catalog.find(c=>c.kind===item.kind);
    const isDraftItem=!draft.isBaseline(item.id);
    const refund=isDraftItem?(cat?.price??0):Math.round((cat?.price??0)*.6);
    note.textContent=isDraftItem?`Newly drafted · removing refunds ${money(refund)} (100%)`:`Pre-existing · removing credits ${money(refund)} (60%) on apply`;
   }else{
    note.textContent='Choose a catalog item below, click furniture on the floor, or Alt-click to clone.';
   }
  }
 }
 const summaryEl=$('#studio-build-summary');
 if(summaryEl){
  const parts:string[]=[];
  if(summary.added.length)parts.push(`+${summary.added.length} added`);
  if(summary.moved.length)parts.push(`${summary.moved.length} moved`);
  if(summary.soldBaseline.length)parts.push(`−${summary.soldBaseline.length} sold`);
  const netText=summary.netCost>0?`Net −${money(summary.netCost)}`:summary.netCost<0?`Net +${money(-summary.netCost)}`:'Net $0';
  const statusText=summary.validation.ok?'Walkable':summary.validation.reason;
  summaryEl.className=`studio-build-summary ${summary.validation.ok?'is-ok':'is-bad'}`;
  summaryEl.textContent=`${netText}${parts.length?' · '+parts.join(', '):''} · ${statusText}`;
 }
 const undoBtn=$<HTMLButtonElement>('#studio-build-undo');if(undoBtn)undoBtn.disabled=!draft.canUndo();
 const redoBtn=$<HTMLButtonElement>('#studio-build-redo');if(redoBtn)redoBtn.disabled=!draft.canRedo();
 const applyBtn=$<HTMLButtonElement>('#studio-build-apply');if(applyBtn)applyBtn.disabled=!summary.validation.ok||!summary.isDirty;
}
function renderBuildDock(){
 const dock=$('#studio-build-dock');if(!draft||!draftTool){dock.hidden=true;return;}dock.hidden=false;
 const snap=engine.getSnapshot(),t=draftTool;
 const selectedId=t.mode==='move'?t.id:t.mode==='select'?t.selectedId:null;
 const selectedItem=selectedId?draft.furniture.find(f=>f.id===selectedId):null;
 const activeKind=t.mode==='place'||t.mode==='move'?t.kind:selectedItem?.kind??null;
 const activeCatalog=activeKind?snap.catalog.find(i=>i.kind===activeKind):null;
 const isDraftSelected=selectedItem?!draft.isBaseline(selectedItem.id):false;
 const signature=`${t.mode}:${activeKind??''}:${selectedId??''}:${isDraftSelected?1:0}`;
 if(dock.dataset.signature!==signature||!dock.innerHTML){
  dock.dataset.signature=signature;
  const heading=t.mode==='move'?`Moving ${activeCatalog?.name??t.kind}`:t.mode==='place'?(activeCatalog?.name??t.kind):selectedItem?(activeCatalog?.name??selectedItem.kind):'Floor layout draft';
  const kicker=t.mode==='move'?'REARRANGE · DRAFT':t.mode==='place'?'BUILD MODE · DRAFT':'SELECTED · DRAFT';
  const catalogHtml=`<div class="studio-build-catalog" role="group" aria-label="Furniture catalog">${snap.catalog.map(c=>`<button type="button" data-catalog-kind="${esc(c.kind)}" class="${t.mode==='place'&&t.kind===c.kind?'is-active':''}">${esc(c.name)} <span>${money(c.price)}</span></button>`).join('')}</div>`;
  const placeControls=(t.mode==='place'||t.mode==='move')?`<div class="studio-build-directions" role="group" aria-label="Move placement cursor"><button data-grid="0,-1" aria-label="Move placement back">↑</button><button data-grid="-1,0" aria-label="Move placement left">←</button><button data-grid="0,1" aria-label="Move placement forward">↓</button><button data-grid="1,0" aria-label="Move placement right">→</button></div><button id="studio-build-rotate" class="studio-secondary">Rotate <kbd>R</kbd></button><button id="studio-build-confirm" class="studio-primary">${t.mode==='move'?'Move here':'Place here'}</button>`:'';
  const itemPrice=activeCatalog?.price??0;
  const itemRefund=isDraftSelected?itemPrice:Math.round(itemPrice*.6);
  const selectedControls=selectedItem?`${t.mode==='select'?`<button id="studio-build-move" class="studio-primary">Move</button>`:''}<button id="studio-build-clone" class="studio-secondary">Place another</button><button id="studio-build-remove" class="studio-secondary studio-danger-btn">${isDraftSelected?`Remove (+${money(itemRefund)})`:`Sell (+${money(itemRefund)})`}</button>`:'';
  dock.innerHTML=`<div class="studio-build-head"><div><span class="studio-kicker">${kicker}</span><strong>${esc(heading)}</strong><p id="studio-build-note"></p></div><div id="studio-build-summary" class="studio-build-summary"></div></div>${catalogHtml}<div class="studio-build-row">${placeControls}${selectedControls}<div class="studio-build-tx"><button id="studio-build-undo" class="studio-secondary" title="Ctrl+Z">Undo</button><button id="studio-build-redo" class="studio-secondary" title="Ctrl+Y">Redo</button><button id="studio-build-revert" class="studio-secondary">Revert all</button><button id="studio-build-apply" class="studio-primary">Apply layout</button></div></div><small>Tap a tile · Arrows move · R rotates · Enter confirms · Click furniture to select · Alt-click clones · Ctrl+Z / Ctrl+Y undo/redo</small>`;
  dock.querySelectorAll<HTMLButtonElement>('[data-catalog-kind]').forEach(btn=>btn.onclick=()=>beginBuild(btn.dataset.catalogKind as StudioFurnitureKind));
  dock.querySelectorAll<HTMLButtonElement>('[data-grid]').forEach(button=>button.onclick=()=>{const [x,z]=button.dataset.grid!.split(',').map(Number);moveGhost(x,z);});
  const rotBtn=$<HTMLButtonElement>('#studio-build-rotate',dock);if(rotBtn)rotBtn.onclick=()=>{if(draftTool&&(draftTool.mode==='place'||draftTool.mode==='move')){draftTool.rotation=draftTool.rotation?0:1;updateGhost();}};
  const confirmBtn=$<HTMLButtonElement>('#studio-build-confirm',dock);if(confirmBtn)confirmBtn.onclick=commitBuild;
  const moveBtn=$<HTMLButtonElement>('#studio-build-move',dock);if(moveBtn&&selectedItem)moveBtn.onclick=()=>beginMove(selectedItem.id);
  const cloneBtn=$<HTMLButtonElement>('#studio-build-clone',dock);if(cloneBtn&&selectedItem)cloneBtn.onclick=()=>beginBuild(selectedItem.kind);
  const removeBtn=$<HTMLButtonElement>('#studio-build-remove',dock);if(removeBtn&&selectedItem)removeBtn.onclick=()=>removeDraftItem(selectedItem.id);
  $('#studio-build-undo',dock).onclick=undoDraft;
  $('#studio-build-redo',dock).onclick=redoDraft;
  $('#studio-build-revert',dock).onclick=revertDraft;
  $('#studio-build-apply',dock).onclick=requestApplyDraft;
 }
 updateGhost();
}
function moveGhost(dx:number,dz:number){if(!draftTool||(draftTool.mode!=='place'&&draftTool.mode!=='move'))return;const snap=engine.getSnapshot();draftTool.col=Math.max(0,Math.min(snap.cols-1,draftTool.col+dx));draftTool.row=Math.max(0,Math.min(snap.rows-1,draftTool.row+dz));updateGhost();}
function commitBuild(){
 if(!draft||!draftTool)return;
 const expansion=engine.state.expansion;
 if(draftTool.mode==='place'){
  const res=draft.place(draftTool.kind,draftTool.col,draftTool.row,draftTool.rotation,expansion);
  if(!res.ok){notify('Cannot place here',res.reason,true);return;}
  const next=findOpenTile(draft,draftTool.kind,draftTool.rotation,undefined,{col:draftTool.col,row:draftTool.row});
  draftTool={...draftTool,col:next.col,row:next.row};
  syncView();updateGhost();
 }else if(draftTool.mode==='move'){
  const res=draft.move(draftTool.id,draftTool.col,draftTool.row,draftTool.rotation,expansion);
  if(!res.ok){notify('Cannot move here',res.reason,true);return;}
  selectDraftItem(draftTool.id);
 }
}
function handlePick(clientX:number,clientY:number,altKey=false){
 if(modalOpen||!started||engine.state.phase!=='playing')return;
 const picked=scene.pick(clientX,clientY);if(!picked)return;
 if(altKey&&picked.furnitureId){
  const list=draft?draft.furniture:engine.state.furniture;
  const item=list.find(f=>f.id===picked.furnitureId);
  if(item){beginBuild(item.kind);return;}
 }
 if(draft&&draftTool){
  if(draftTool.mode==='place'){
   if(picked.furnitureId){selectDraftItem(picked.furnitureId);return;}
   draftTool.col=picked.col;draftTool.row=picked.row;updateGhost();return;
  }
  if(draftTool.mode==='move'){draftTool.col=picked.col;draftTool.row=picked.row;updateGhost();return;}
  if(picked.furnitureId){selectDraftItem(picked.furnitureId);return;}
  draftTool={mode:'select',selectedId:null};scene.setSelection(null);syncView();return;
 }
 if(picked.workerId){const story=getStudioStoryViews(engine.state).find(view=>view.status==='decision'&&view.workerIds.includes(picked.workerId!));if(story)showStory(story.id);else showPanel('team');return;}
 if(picked.furnitureId){scene.setSelection(picked.furnitureId);showPanel('furniture',picked.furnitureId);return;}
}
canvas.addEventListener('pointerdown',e=>{pointerDown={x:e.clientX,y:e.clientY};});
canvas.addEventListener('pointerup',e=>{if(pointerDown&&Math.hypot(e.clientX-pointerDown.x,e.clientY-pointerDown.y)<10)handlePick(e.clientX,e.clientY,e.altKey);pointerDown=null;});
canvas.addEventListener('pointermove',e=>{if(!draft||!draftTool||(draftTool.mode!=='place'&&draftTool.mode!=='move')||e.pointerType==='touch'||modalOpen)return;const pick=scene.pick(e.clientX,e.clientY);if(pick){draftTool.col=pick.col;draftTool.row=pick.row;updateGhost();}});
canvas.addEventListener('wheel',e=>{if(modalOpen)return;e.preventDefault();scene.zoom(e.deltaY>0?-.07:.07);},{passive:false});
document.addEventListener('keydown',e=>{
 if(e.key==='Tab'&&modalOpen){const focusables=Array.from(modal.querySelectorAll<HTMLElement>('button:not([disabled]),input,select,a[href],[tabindex="0"]')).filter(node=>node.offsetParent!==null);if(!focusables.length)return;if(e.shiftKey&&document.activeElement===focusables[0]){e.preventDefault();focusables.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===focusables.at(-1)){e.preventDefault();focusables[0].focus();}return;}
 if(e.key==='Escape'){if(modalOpen){closeModal();return;}if(draft){requestExitDraft();return;}togglePause();return;}
 if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLTextAreaElement||modalOpen)return;
 if(draft&&(e.ctrlKey||e.metaKey)){
  const k=e.key.toLowerCase();
  if(k==='z'&&!e.shiftKey){e.preventDefault();undoDraft();return;}
  if(k==='y'||(k==='z'&&e.shiftKey)){e.preventDefault();redoDraft();return;}
 }
 if((e.target instanceof HTMLButtonElement||(e.target instanceof Element&&e.target.closest('a')))&&(e.key===' '||e.key==='Enter'))return;
 if(draft&&draftTool){
  if(draftTool.mode==='place'||draftTool.mode==='move'){
   const dirs:Record<string,[number,number]>={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
   if(dirs[e.key]){e.preventDefault();moveGhost(...dirs[e.key]);}
   if(e.key.toLowerCase()==='r'){e.preventDefault();draftTool.rotation=draftTool.rotation?0:1;updateGhost();}
   if(e.key==='Enter'){e.preventDefault();commitBuild();}
  }
  return;
 }
 if(!started||e.repeat)return;const key=e.key.toLowerCase();if(key===' '){e.preventDefault();togglePause();}if(key==='b')showPanel('build');if(key==='p')showPanel('projects');if(key==='t')showPanel('team');if(key==='m')showPanel('market');if(key==='q')scene.rotate(-Math.PI/4);if(key==='r')scene.rotate(Math.PI/4);
});
labels.addEventListener('click',e=>{const story=(e.target as Element).closest<HTMLButtonElement>('[data-story]');if(story){showStory(story.dataset.story!);return;}if((e.target as Element).closest('[data-production-board]')){showPanel('projects');return;}const button=(e.target as Element).closest<HTMLButtonElement>('[data-person]');if(button){const view=getStudioStoryViews(engine.state).find(item=>item.status==='decision'&&item.workerIds.includes(button.dataset.person!));if(view)showStory(view.id);else showPanel('team');}});
window.addEventListener('resize',()=>scene?.resize());window.addEventListener('pagehide',()=>{if(started&&!draft)save();});
function updateWorkerLabels(){
 if(!started||modalOpen||draft){labels.hidden=true;return;}labels.hidden=false;
 const visible=scene.getWorkers().filter(worker=>worker.x>30&&worker.x<innerWidth-30&&worker.y>145&&worker.y<innerHeight-160);
 let markup=visible.map(worker=>{const person=engine.state.workers.find(w=>w.id===worker.id);if(!person)return'';const project=engine.state.projects.find(p=>p.id===person.projectId);const session=engine.state.life?.sessions.find(item=>item.workerIds.includes(person.id));const remaining=session?Math.max(0,Math.ceil(session.ends-((engine.state.day-1)*480+engine.state.minute))):0;const status=session?`${session.kind==='training'?'Practising '+session.skill:session.kind==='mediation'?'Working things out':session.kind==='project-review'?'Client review':'Client check-in'} · ${remaining} min`:person.onBreak?'Taking a break':project&&['Working','Planning','Reviewing work'].includes(worker.activity)?`${Math.floor(project.workDone/project.workTotal*100)}% · ${project.brief.skill}`:worker.activity;return`<button class="studio-person ${session?'in-session':person.fatigue>75?'tired':''}" data-person="${esc(worker.id)}" style="left:${Math.round(worker.x)}px;top:${Math.round(worker.y)}px"><span>${esc(person.founder?'You':person.name)}</span><small>${esc(status)}</small></button>`;}).join('');
 const board=scene.getProductionBoardLabel?.();
 if(board&&board.x>80&&board.x<innerWidth-80&&board.y>120&&board.y<innerHeight-155)markup+=`<button class="studio-board-label" data-production-board style="left:${Math.round(board.x)}px;top:${Math.round(board.y)}px"><span>PRODUCTION</span><strong>${esc(board.label)}</strong>${srOnly(' · Open production board')}</button>`;
 const marker=scene.getStoryMarker();
 if(marker&&marker.x>50&&marker.x<innerWidth-50&&marker.y>150&&marker.y<innerHeight-130)markup+=`<button class="studio-story-marker" data-story="${esc(marker.storyId)}" style="left:${Math.round(marker.x)}px;top:${Math.round(marker.y)}px">${icon('story')}<span>Listen</span>${srOnly(`: ${marker.title}`)}</button>`;
 const whisper=getStudioWhispers(engine.state)[0],speaker=whisper&&visible.find(worker=>worker.id===whisper.workerId);
 if(speaker&&!marker)markup+=`<div class="studio-whisper" style="left:${Math.round(speaker.x)}px;top:${Math.round(speaker.y+10)}px"><q>${esc(whisper.text)}</q></div>`;
 if(markup!==lastWorkerMarkup){lastWorkerMarkup=markup;labels.innerHTML=markup;}
}
function updateSound(){
 const s=engine.state,working=s.workers.filter(worker=>worker.projectId&&!worker.onBreak&&!studioStoryBusy(s,worker.id)&&!s.life.sessions.some(session=>session.workerIds.includes(worker.id))&&s.projects.some(project=>project.id===worker.projectId&&project.status==='active'&&(!project.production||project.production.change?.status!=='pending'&&project.production.stages.some(stage=>stage.status==='working')))).length;
 sound.update({minute:s.minute,day:s.day,weather:scene.getAtmosphere().weather,working,inConversation:!!focusedStoryId||!!getActiveStudioMoment(s),paused:!started||document.hidden||paused||!!draft||s.phase!=='playing'||modalOpen&&!focusedStoryId});
}
document.addEventListener('visibilitychange',()=>{if(scene)updateSound();});
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='j'&&!modalOpen&&!draft&&started&&!(e.target instanceof HTMLInputElement)&&!(e.target instanceof HTMLSelectElement))showChronicle();});
function frame(now:number){
 const dt=Math.min(.1,Math.max(0,(now-lastFrame)/1000));lastFrame=now;visualTime+=dt;
 if(started&&!paused&&!modalOpen&&!draft&&engine.state.phase==='playing'&&!document.hidden)engine.tick(dt*4*speed);
 scene.update(dt,visualTime,speed);scene.render();hudClock+=dt;saveClock+=dt;
 if(hudClock>.3){hudClock=0;syncView();updateWorkerLabels();updateSound();if(started&&engine.state.phase!=='playing')checkPhase();}
 if(saveClock>4){saveClock=0;if(started&&!draft)save();}
 requestAnimationFrame(frame);
}
try{scene=new StudioScene(canvas);renderShell();syncView();if(!started)showIntro();else checkPhase();requestAnimationFrame(frame);}catch(error){app.innerHTML=`<div class="studio-boot-error"><h1>The studio could not open.</h1><p>Please reload to try again. Your saved game has not been replaced.</p><a href="/">Return to Office Hours</a></div>`;console.error(error);}
