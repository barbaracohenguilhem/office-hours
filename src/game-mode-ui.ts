import {
  GAME_MODES,
  type GameMode,
  modeProgress,
  SEPARATE_STORIES,
  sharedTerms,
  switchGameMode,
} from './game-modes';
import { officeVault, studioVault } from './save-vault';
import './game-chrome.css';

const esc = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function modeGuide(mode: GameMode): string {
  const info = GAME_MODES[mode];
  return `<section class="game-mode-guide" aria-label="${esc(info.name)} goals"><span class="game-eyebrow">OFFICE HOURS / ${esc(info.name.toUpperCase())}</span><h3>${esc(info.role)}</h3><p>${esc(info.goal)}</p><p>${esc(info.money)}</p><details><summary>Familiar controls, a different responsibility</summary><dl>${sharedTerms(
    mode,
  )
    .map((item) => `<div><dt>${esc(item.term)}</dt><dd>${esc(item.meaning)}</dd></div>`)
    .join('')}</dl></details></section>`;
}
export function mountModeChooser(
  host: HTMLElement,
  current: GameMode,
  options: { beforeSwitch: () => boolean; onBack: () => void; onSaves: () => void },
): void {
  host.innerHTML = `<p class="game-mode-note">${esc(SEPARATE_STORIES)}</p><div class="game-mode-cards">${(
    ['office', 'studio'] as const
  )
    .map((mode) => {
      const info = GAME_MODES[mode],
        vault = mode === 'office' ? officeVault : studioVault;
      return `<article class="game-mode-card ${mode === current ? 'is-current' : ''}"><span class="game-eyebrow">${mode === current ? 'YOU ARE HERE' : 'ANOTHER SIDE OF OFFICE HOURS'}</span><h3>${esc(info.name)}</h3><strong>${esc(info.role)}</strong><p>${esc(info.goal)}</p><p class="game-mode-money">${esc(info.money)}</p><small>${esc(modeProgress(mode, vault.read()))}</small><button type="button" class="game-action ${mode === current ? 'is-secondary' : ''}" data-mode="${mode}">${mode === current ? 'Back to ' + info.name : 'Save & switch to ' + info.name}</button></article>`;
    })
    .join(
      '',
    )}</div><p class="game-mode-error" role="status" aria-live="polite"></p><button class="game-action is-secondary" id="mode-saves">Saves & recovery</button>`;
  host.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => {
    button.onclick = () => {
      const mode = button.dataset.mode as GameMode;
      if (mode === current) {
        options.onBack();
        return;
      }
      if (
        !switchGameMode(current, mode, options.beforeSwitch, (path) => window.location.assign(path))
      ) {
        host.querySelector('.game-mode-error')!.textContent =
          'Could not save your current story. Export it in Saves & recovery before leaving this mode.';
        host.querySelector<HTMLButtonElement>('#mode-saves')!.focus();
        return;
      }
    };
  });
  host.querySelector<HTMLButtonElement>('#mode-saves')!.onclick = options.onSaves;
}
