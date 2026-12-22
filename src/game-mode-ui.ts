import {GAME_MODES,SHARED_UI,SEPARATE_STORIES,sharedTerms,modeProgress,switchGameMode,type GameMode} from './game-modes';
import {officeVault,studioVault} from './save-vault';
import './game-chrome.css';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

export type PauseIconName='play'|'sound'|'sun'|'settings'|'check'|'modes'|'saves'|'info'|'home'|'chevron';

export interface PauseMenuItem{
 id:string;
 icon:PauseIconName;
 label:string;
 badge?:string;
 badgeTone?:'default'|'action';
 pressed?:boolean;
 chevron?:boolean;
 onClick:(button:HTMLButtonElement)=>void;
}

export interface PauseMenuOptions{
 resumeId?:string;
 resumeLabel?:string;
 onResume:()=>void;
 items:PauseMenuItem[];
 note?:string;
}

const PAUSE_ICONS:Record<PauseIconName,string>={
 play:'<polygon points="6,4 19,12 6,20" fill="currentColor" stroke="none"/>',
 sound:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
 settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',
 check:'<polyline points="20 6 9 17 4 12"/>',
 modes:'<rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/>',
 saves:'<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
 info:'<circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
 home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/>',
 chevron:'<polyline points="9 18 15 12 9 6"/>',
};

function pauseIcon(name:PauseIconName,cls=''):string{
 return `<svg${cls?` class="${cls}"`:''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PAUSE_ICONS[name]}</svg>`;
}

export function createModeSwitcher(mode:GameMode,onOpen:()=>void,options?:{id?:string;className?:string}):HTMLButtonElement{
 const button=document.createElement('button');
 button.type='button';
 if(options?.id)button.id=options.id;
 button.className=['game-mode-pill',options?.className].filter(Boolean).join(' ');
 button.textContent=`${GAME_MODES[mode].name} · Modes`;
 button.setAttribute('aria-label',`${GAME_MODES[mode].name} · ${SHARED_UI.modes}`);
 button.title=SHARED_UI.modes;
 button.onclick=onOpen;
 return button;
}

export function mountPauseMenu(host:HTMLElement,options:PauseMenuOptions):void{
 const resumeId=options.resumeId||'resume-game';
 const resumeLabel=options.resumeLabel??SHARED_UI.resume;
 const note=options.note??'Progress saves on this device. Your story will be here when you come back.';
 host.innerHTML=`<button type="button" class="game-pause-resume" id="${esc(resumeId)}"><span>${esc(resumeLabel)}</span>${pauseIcon('play')}</button><ul class="game-pause-list">${options.items.map(item=>`<li><button type="button" class="game-pause-row" id="${esc(item.id)}"${typeof item.pressed==='boolean'?` aria-pressed="${item.pressed}"`:''}><span class="game-pause-row-label">${pauseIcon(item.icon)}<span>${esc(item.label)}</span></span>${item.badge?`<span class="game-pause-row-badge${item.badgeTone==='action'?' is-action':''}">${esc(item.badge)}</span>`:item.chevron?pauseIcon('chevron','game-pause-row-chevron'):''}</button></li>`).join('')}</ul><p class="game-pause-note">${esc(note)}</p>`;
 host.querySelector<HTMLButtonElement>(`#${CSS.escape(resumeId)}`)!.onclick=options.onResume;
 for(const item of options.items){
  const btn=host.querySelector<HTMLButtonElement>(`#${CSS.escape(item.id)}`);
  if(btn)btn.onclick=()=>item.onClick(btn);
 }
}

export function modeGuide(mode:GameMode):string{
 const info=GAME_MODES[mode];
 return `<section class="game-mode-guide" aria-label="${esc(info.name)} goals"><span class="game-eyebrow">OFFICE HOURS / ${esc(info.name.toUpperCase())}</span><h3>${esc(info.role)}</h3><p>${esc(info.goal)}</p><p>${esc(info.money)}</p><details><summary>Familiar controls, a different responsibility</summary><dl>${sharedTerms(mode).map(item=>`<div><dt>${esc(item.term)}</dt><dd>${esc(item.meaning)}</dd></div>`).join('')}</dl></details></section>`;
}
export function mountModeChooser(host:HTMLElement,current:GameMode,options:{beforeSwitch:()=>boolean;onBack:()=>void;onSaves:()=>void}):void{
 host.innerHTML=`<p class="game-mode-note">${esc(SEPARATE_STORIES)}</p><div class="game-mode-cards">${(['office','studio'] as const).map(mode=>{
 const info=GAME_MODES[mode],vault=mode==='office'?officeVault:studioVault;
 return `<article class="game-mode-card ${mode===current?'is-current':''}"><span class="game-eyebrow">${mode===current?'YOU ARE HERE':'ANOTHER SIDE OF OFFICE HOURS'}</span><h3>${esc(info.name)}</h3><strong>${esc(info.role)}</strong><p>${esc(info.goal)}</p><p class="game-mode-money">${esc(info.money)}</p><small>${esc(modeProgress(mode,vault.read()))}</small><button type="button" class="game-action ${mode===current?'is-secondary':''}" data-mode="${mode}">${mode===current?'Back to '+info.name:'Save & switch to '+info.name}</button></article>`;
 }).join('')}</div><p class="game-mode-error" role="status" aria-live="polite"></p><button class="game-action is-secondary" id="mode-saves">${esc(SHARED_UI.saves)}</button>`;
 host.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button=>button.onclick=()=>{
  const mode=button.dataset.mode as GameMode;if(mode===current){options.onBack();return;}
  if(!switchGameMode(current,mode,options.beforeSwitch,path=>window.location.assign(path))){host.querySelector('.game-mode-error')!.textContent='Could not save your current story. Export it in Saves & recovery before leaving this mode.';host.querySelector<HTMLButtonElement>('#mode-saves')!.focus();return;}
 });
 host.querySelector<HTMLButtonElement>('#mode-saves')!.onclick=options.onSaves;
}
