import { createLiveRegion } from './a11y-ui';
import type { OfficeChoice, OfficePolicy } from './office-contract';
import type {
  PoliticsAction,
  PoliticsBridge,
  PoliticsCandidate,
  PoliticsClue,
  PoliticsEncounter,
  PoliticsSnapshot,
  PoliticsVerdict,
} from './politics-contract';
import type { ActionResult } from './simulation';
import './politics-ui.css';

export type PoliticsTab = 'promotion' | 'notes' | 'results';
export interface PoliticsOptions {
  onResult: (result: ActionResult) => void;
  onFindEncounter?: (encounter: PoliticsEncounter) => void;
  initialTab?: PoliticsTab;
}
export interface OverheardOptions {
  onResult: (result: ActionResult) => void;
  onNotebook?: () => void;
  onClose?: () => void;
}

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const signed = (n: number): string =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n * 10) / 10)}`;
const safeNumber = (n: number): number => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0);
const policyLabel = (policy: OfficePolicy): string =>
  ({ craft: 'Quality & craft', balanced: 'A healthier team', growth: 'Growth & delivery' })[policy];
const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((v) => v[0] || '')
    .join('');
const glyph = (name: 'arrow' | 'note' | 'ear' | 'check' | 'clock' | 'person' | 'seal'): string => {
  const paths = {
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    note: '<path d="M6 3h13v18H6zM6 7H3M6 12H3M6 17H3M10 8h5M10 12h5M10 16h3"/>',
    ear: '<path d="M7 9a5 5 0 0 1 10 0c0 4-4 4-4 7a3 3 0 0 1-6 0M10 9a2 2 0 0 1 4 0c0 2-3 2-3 4M20 5a9 9 0 0 1 0 8"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    person: '<circle cx="12" cy="8" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
    seal: '<path d="m12 3 2.5 2 3.2-.1.4 3.2L20 11l-1.9 2.9-.4 3.2-3.2-.1-2.5 2-2.5-2-3.2.1-.4-3.2L4 11l1.9-2.9.4-3.2 3.2.1L12 3Z"/><path d="m9 11 2 2 4-4"/>',
  };
  return `<svg class="po-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
};
const paragraphs = (body: string): string =>
  body
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
const transcript = (clue: PoliticsClue): string => {
  const speakers = clue.speakers.filter(Boolean);
  if (!speakers.length) return paragraphs(clue.body);
  const names = speakers.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const parts = clue.body.split(new RegExp(`(?=(?:${names}):\\s)`)).filter((part) => part.trim());
  return parts
    .map((part) => {
      const speaker = speakers.find((name) => part.trimStart().startsWith(`${name}:`));
      if (!speaker) return paragraphs(part);
      const body = part
        .trimStart()
        .slice(speaker.length + 1)
        .trim();
      return `<div class="po-utterance"><strong>${esc(speaker)}</strong><div>${paragraphs(body)}</div></div>`;
    })
    .join('');
};
let instanceId = 0;

/** Owns only the modal body. The caller owns pausing, opening and closing the modal. */
export function mountPolitics(
  container: HTMLElement,
  bridge: PoliticsBridge,
  options: PoliticsOptions,
): () => void {
  const uid = `po-${++instanceId}`;
  const root = document.createElement('section');
  root.className = 'po';
  root.setAttribute('aria-label', 'Career and office notebook');
  container.replaceChildren(root);
  container.classList.add('po-host');
  const liveRegion = createLiveRegion(container);
  const modal = container.closest('.modal');
  modal?.classList.add('po-modal');
  let disposed = false;
  let active: PoliticsTab = options.initialTab || 'promotion';
  let notice = '';
  let noticeBad = false;
  let actions = new Map<string, PoliticsAction>();
  let snapshot = bridge.getSnapshot();

  const bind = (key: string, action: PoliticsAction): string => {
    actions.set(key, action);
    return key;
  };
  const button = (
    choice: OfficeChoice,
    key: string,
    action: PoliticsAction,
    kind = 'secondary',
  ): string => {
    bind(key, action);
    return `<div class="po-control"><button type="button" class="po-button ${kind}" data-po-action="${esc(key)}" data-po-focus="${esc(key)}"${choice.disabled ? ' disabled' : ''}${choice.disabled && choice.reason ? ` aria-describedby="${uid}-${esc(key)}-reason"` : ''}>${esc(choice.label)}${glyph(choice.disabled ? 'clock' : 'arrow')}</button>${choice.detail ? `<p class="po-control-detail">${esc(choice.detail)}</p>` : ''}${choice.disabled && choice.reason ? `<p class="po-reason" id="${uid}-${esc(key)}-reason">${esc(choice.reason)}</p>` : ''}</div>`;
  };
  const candidate = (person: PoliticsCandidate): string =>
    `<article class="po-candidate ${person.id === 'player' ? 'po-you' : ''}"><div class="po-candidate-head"><span class="po-avatar po-avatar-${person.id}" aria-hidden="true">${esc(initials(person.name))}</span><div><span class="po-kicker">${person.id === 'player' ? 'Your candidacy' : 'Candidate'}</span><h4>${esc(person.name)}</h4></div>${person.id === 'player' ? '<span class="po-you-label">You</span>' : ''}</div><p class="po-candidate-platform">${esc(policyLabel(person.platform))}</p><p class="po-candidate-statement">${esc(person.statement)}</p><div class="po-standing"><span>${esc(person.standing)}</span><strong>${safeNumber(person.score)}<small>points</small></strong></div>${person.endorsedBy.length ? `<p class="po-supporters"><span>Backed by</span>${person.endorsedBy.map(esc).join(', ')}</p>` : '<p class="po-supporters po-muted">No endorsements yet.</p>'}<details class="po-breakdown"><summary>What shapes this score</summary><dl>${person.breakdown.map((b) => `<div><dt>${esc(b.label)}</dt><dd>${signed(b.points)}</dd></div>`).join('')}</dl></details></article>`;

  function promotion(): string {
    const s = snapshot;
    const apply = s.actions.find((a) => a.id === 'apply');
    const prepare = s.actions.find((a) => a.id === 'prepare');
    const stage = s.status === 'resolved' ? 3 : s.applied ? 2 : 1;
    return `<header class="po-opening"><div><span class="po-kicker">Meridian · Selection round ${safeNumber(s.cycle)}</span><h3>${esc(s.title)}</h3><p>${esc(s.briefing)}</p></div><div class="po-deadline"><span>${glyph('clock')}${s.status === 'resolved' ? 'Review complete' : 'Selection review'}</span><strong>${esc(s.deadline)}</strong><small>${s.status === 'resolved' ? 'The decision is in' : `${safeNumber(s.daysRemaining)} ${s.daysRemaining === 1 ? 'day' : 'days'} remaining`}</small></div></header><ol class="po-stages" aria-label="Application progress"><li class="${stage >= 1 ? 'is-current' : ''}"><span>01</span>Put your name forward</li><li class="${stage >= 2 ? 'is-current' : ''}"><span>02</span>Make your case</li><li class="${stage === 3 ? 'is-current' : ''}"><span>03</span>The decision</li></ol>${s.status === 'resolved' && s.result ? `<div class="po-result-preview"><span>${glyph('seal')}</span><div><strong>${esc(s.result.headline)}</strong><p>${esc(s.result.body)}</p><button type="button" class="po-text-button" data-po-tab="results" data-po-focus="read-verdict">Read the selection report ${glyph('arrow')}</button></div></div>` : ''}<section class="po-section" aria-labelledby="${uid}-candidates"><div class="po-section-heading"><div><span class="po-kicker">One role. Three different futures.</span><h3 id="${uid}-candidates">The candidates</h3></div><span class="po-caption">${s.status === 'resolved' ? 'Final assessment' : 'Current assessment · can change'}</span></div><div class="po-candidate-list">${s.candidates.map(candidate).join('')}</div></section>${
      s.status !== 'resolved'
        ? `<section class="po-application po-section" aria-labelledby="${uid}-case"><div class="po-application-intro"><span class="po-kicker">${s.applied ? 'Your name is on the list' : 'A seat at the table'}</span><h3 id="${uid}-case">${s.applied ? 'What will you stand for?' : 'Make the next move.'}</h3><p>${s.applied ? 'Choose the kind of office you want to lead, build a record of good work and ask people for their support.' : 'Your everyday work matters. Put yourself forward to turn that record into a promotion.'}</p>${apply ? button(apply, 'apply', { type: 'apply' }, s.applied ? 'secondary' : 'primary') : ''}</div><div class="po-pitch"><h4>Your platform</h4><div class="po-platforms">${(
            ['balanced', 'craft', 'growth'] as OfficePolicy[]
          )
            .map((policy) => {
              const c = s.actions.find((a) => a.id === `platform-${policy}`);
              if (!c) return '';
              const key = `platform-${policy}`;
              bind(key, { type: 'platform', platform: policy });
              return `<div><button type="button" class="po-platform ${s.platform === policy ? 'is-selected' : ''}" data-po-action="${key}" data-po-focus="${key}" aria-pressed="${s.platform === policy}"${c.disabled ? ' disabled' : ''}${c.disabled && c.reason ? ` aria-describedby="${uid}-${key}-reason"` : ''}><span><strong>${esc(c.label)}</strong><small>${esc(c.detail)}</small></span><span class="po-radio" aria-hidden="true">${s.platform === policy ? glyph('check') : ''}</span></button>${c.disabled && c.reason ? `<p class="po-reason" id="${uid}-${key}-reason">${esc(c.reason)}</p>` : ''}</div>`;
            })
            .join(
              '',
            )}</div><div class="po-preparation"><span>Preparation <strong>${safeNumber(s.preparation)}</strong></span><span>Evidence <strong>${safeNumber(s.evidence)}</strong></span></div>${prepare ? button(prepare, 'prepare', { type: 'prepare' }) : ''}</div></section><section class="po-section" aria-labelledby="${uid}-support"><div class="po-section-heading"><div><span class="po-kicker">People have their own reasons</span><h3 id="${uid}-support">Earn their backing</h3></div></div><div class="po-endorsements">${s.endorsements.map((e) => `<article class="po-endorsement"><div class="po-endorsement-heading"><span class="po-avatar" aria-hidden="true">${esc(initials(e.name))}</span><div><h4>${esc(e.name)}</h4><p>${esc(e.preference)}</p></div></div><p class="po-endorsement-status">${esc(e.status)}</p>${button(e.action, `endorse-${e.id}`, { type: 'endorsement', npcId: e.id })}</article>`).join('')}</div></section>`
        : ''
    }<aside class="po-boss"><span>${glyph('person')}</span><div><span class="po-kicker">Leading the department</span><strong>${esc(s.currentBoss.name)} <small>${esc(policyLabel(s.currentBoss.policy))}</small></strong><p>${esc(s.currentBoss.detail)}</p></div></aside>`;
  }

  function clueCard(clue: PoliticsClue, index: number): string {
    return `<article class="po-clue ${clue.resolved ? 'is-resolved' : ''}"><div class="po-clue-margin"><span>NOTE</span><strong>${String(index + 1).padStart(2, '0')}</strong><i></i></div><div class="po-clue-content"><div class="po-clue-meta"><span>Day ${safeNumber(clue.heardDay)} · ${esc(clue.location)}</span><span class="po-pill">${clue.resolved ? 'Acted on' : 'Your decision'}</span></div><h3>${esc(clue.title)}</h3><p class="po-speakers">${clue.speakers.map(esc).join(' & ')}</p><div class="po-transcript">${transcript(clue)}</div>${clue.consequence ? `<div class="po-consequence">${glyph('check')}<div><strong>What happened next</strong><p>${esc(clue.consequence)}</p></div></div>` : ''}${
      clue.resolved
        ? `<p class="po-resolution">${clue.chosen ? `Your choice: ${esc(clue.choices.find((c) => c.id === clue.chosen)?.label || clue.chosen)}` : 'This moment is part of your history.'}</p>`
        : `<div class="po-clue-choices">${clue.choices
            .map((c, i) => {
              const key = `clue-${clue.id}-${i}`;
              bind(key, { type: 'clue', id: clue.id, choice: c.id });
              return choiceMarkup(c, key, uid);
            })
            .join('')}</div>`
    }</div></article>`;
  }

  function notes(): string {
    const s = snapshot;
    return `<header class="po-notes-heading"><span class="po-kicker">Private notes · ${esc(s.time)}</span><h3>The things between meetings.</h3><p>What you hear can change what you do next. These are the conversations you have actually found.</p></header><aside class="po-listening"><span class="po-listening-icon">${glyph('ear')}</span><div><span class="po-kicker">Around the office</span><p>${esc(s.listeningHint)}</p>${s.activeEncounter && options.onFindEncounter ? '<button type="button" class="po-text-button" data-po-find data-po-focus="find-conversation">Walk over and listen ' + glyph('arrow') + '</button>' : ''}</div><span class="po-heard-count"><strong>${safeNumber(s.overheardToday)}</strong>heard today</span></aside>${
      s.clues.length
        ? `<div class="po-clues">${[...s.clues]
            .sort((a, b) => b.heardDay - a.heardDay)
            .map((clue, index) => clueCard(clue, s.clues.length - index - 1))
            .join('')}</div>`
        : `<div class="po-empty"><span>${glyph('note')}</span><h3>A fresh page.</h3><p>Take a walk through the studio. When a conversation is happening nearby, use the Listen prompt to hear it. You can decide what to do with it here.</p><small>You do not need to choose immediately.</small></div>`
    }`;
  }

  function verdict(report: PoliticsVerdict, current = false): string {
    const max = Math.max(1, ...report.scores.map((s) => s.score));
    const byId = new Map(snapshot.candidates.map((c) => [c.id, c]));
    const extension = report as PoliticsVerdict & {
      effects?: string[];
      scores: (PoliticsVerdict['scores'][number] & {
        breakdown?: { label: string; points: number }[];
      })[];
    };
    return `<article class="po-report"><header class="po-report-heading"><span class="po-kicker">Selection report · Day ${safeNumber(report.day)}</span><span class="po-report-seal">${glyph('seal')}</span><h3>${esc(report.headline)}</h3><div class="po-winner"><span class="po-avatar po-avatar-${report.winner}">${esc(initials(report.winnerName))}</span><div><span>Appointed to the role</span><strong>${esc(report.winnerName)}</strong></div></div></header><div class="po-report-body">${paragraphs(report.body)}</div><section class="po-final-scores" aria-label="Final candidate scores"><h4>The decision, in numbers</h4><p>The final assessment includes work, preparation and support.</p>${[
      ...extension.scores,
    ]
      .sort((a, b) => b.score - a.score)
      .map((candidate) => {
        const breakdown =
          candidate.breakdown || (current ? byId.get(candidate.id)?.breakdown : undefined);
        return `<div class="po-score-row ${candidate.id === report.winner ? 'is-winner' : ''}"><div><span>${esc(candidate.name)}${candidate.id === report.winner ? '<small>Selected</small>' : ''}</span><strong>${safeNumber(candidate.score)} <small>points</small></strong></div><div class="po-score-track" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, (candidate.score / max) * 100))}%"></span></div>${breakdown?.length ? `<details class="po-breakdown"><summary>Score breakdown</summary><dl>${breakdown.map((b) => `<div><dt>${esc(b.label)}</dt><dd>${signed(b.points)}</dd></div>`).join('')}</dl></details>` : ''}</div>`;
      })
      .join(
        '',
      )}</section>${report.endorsements.length ? `<section class="po-report-support"><h4>Who backed whom</h4>${report.endorsements.map((e) => `<div><strong>${esc(e.name)}</strong><span>${esc(report.scores.find((c) => c.id === e.candidate)?.name || e.candidate)}${e.changed ? '<small>Changed their backing</small>' : ''}</span></div>`).join('')}</section>` : ''}${extension.effects?.length ? `<section class="po-report-effects"><h4>What changes at work</h4><ul>${extension.effects.map((effect) => `<li>${esc(effect)}</li>`).join('')}</ul></section>` : ''}</article>`;
  }

  function results(): string {
    const s = snapshot;
    const reports = [...(s.result ? [s.result] : []), ...s.history]
      .filter((report, index, array) => array.findIndex((r) => r.id === report.id) === index)
      .sort((a, b) => b.day - a.day);
    return `<header class="po-notes-heading"><span class="po-kicker">The record</span><h3>Every decision leaves a mark.</h3><p>Who got the role, what earned it, and what it means for your working life.</p></header>${reports.length ? `<div class="po-reports">${reports.map((r, index) => (index === 0 ? verdict(r, s.status === 'resolved' && r.id === s.result?.id) : `<details class="po-past-report"><summary><span><small>Day ${safeNumber(r.day)}</small><strong>${esc(r.headline)}</strong></span>${glyph('arrow')}</summary>${verdict(r, false)}</details>`)).join('')}</div>` : `<div class="po-empty"><span>${glyph('seal')}</span><h3>The role is still open.</h3><p>The selection review is ${esc(s.deadline)}. Work, preparation, endorsements and your decisions will shape the result.</p><button type="button" class="po-button secondary" data-po-tab="promotion" data-po-focus="back-to-race">See the candidates ${glyph('arrow')}</button></div>`}`;
  }

  function render(focusKey?: string): void {
    if (disposed) return;
    snapshot = bridge.getSnapshot();
    actions = new Map();
    const scroll = container.scrollTop;
    const savedFocus =
      focusKey ||
      (root.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)?.dataset.poFocus
        : undefined);
    const tabs: [PoliticsTab, string, string][] = [
      ['promotion', 'The promotion', String(snapshot.candidates.length)],
      ['notes', 'Field notes', String(snapshot.clues.length)],
      ['results', 'The record', ''],
    ];
    root.innerHTML = `<nav class="po-tabs" role="tablist" aria-label="Career notebook">${tabs.map(([id, label, count]) => `<button type="button" role="tab" id="${uid}-tab-${id}" aria-controls="${uid}-panel" aria-selected="${active === id}" tabindex="${active === id ? 0 : -1}" data-po-tab="${id}" data-po-focus="tab-${id}" class="${active === id ? 'is-active' : ''}">${esc(label)}${count ? `<span>${count}</span>` : ''}</button>`).join('')}</nav>${notice ? `<div class="po-notice ${noticeBad ? 'is-warning' : ''}">${glyph(noticeBad ? 'clock' : 'check')}<span>${esc(notice)}</span><button type="button" data-po-dismiss data-po-focus="dismiss-notice" aria-label="Dismiss update">×</button></div>` : ''}<div class="po-panel" role="tabpanel" id="${uid}-panel" aria-labelledby="${uid}-tab-${active}" tabindex="0">${active === 'promotion' ? promotion() : active === 'notes' ? notes() : results()}</div>`;
    container.scrollTop = scroll;
    if (savedFocus) {
      const focusable = [...root.querySelectorAll<HTMLElement>('[data-po-focus]')].find(
        (el) => el.dataset.poFocus === savedFocus && !(el as HTMLButtonElement).disabled,
      );
      if (focusable) focusable.focus({ preventScroll: true });
      else if (notice)
        root.querySelector<HTMLElement>('[data-po-dismiss]')?.focus({ preventScroll: true });
    }
  }

  function onClick(event: MouseEvent): void {
    const buttonEl = (event.target as Element)?.closest<HTMLButtonElement>('button');
    if (!buttonEl || !root.contains(buttonEl) || buttonEl.disabled || disposed) return;
    if (buttonEl.dataset.poTab) {
      active = buttonEl.dataset.poTab as PoliticsTab;
      notice = '';
      liveRegion.clear();
      container.scrollTop = 0;
      render(`tab-${active}`);
      return;
    }
    if (buttonEl.hasAttribute('data-po-dismiss')) {
      notice = '';
      liveRegion.clear();
      render(`tab-${active}`);
      return;
    }
    if (buttonEl.hasAttribute('data-po-find')) {
      const encounter = bridge.getSnapshot().activeEncounter;
      if (encounter) options.onFindEncounter?.(encounter);
      return;
    }
    const action = actions.get(buttonEl.dataset.poAction || '');
    if (!action) return;
    const result = bridge.act(action);
    notice = result.message || result.title;
    noticeBad = !result.ok;
    liveRegion.announce(notice);
    options.onResult(result);
    if (!disposed && container.isConnected) render(buttonEl.dataset.poFocus);
  }

  function onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (
      target.getAttribute('role') !== 'tab' ||
      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const tabs: PoliticsTab[] = ['promotion', 'notes', 'results'];
    const current = tabs.indexOf(active);
    active =
      event.key === 'Home'
        ? tabs[0]
        : event.key === 'End'
          ? tabs[2]
          : tabs[(current + (event.key === 'ArrowRight' ? 1 : 2)) % 3];
    notice = '';
    liveRegion.clear();
    container.scrollTop = 0;
    render(`tab-${active}`);
  }
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeydown);
  render();
  return () => {
    if (disposed) return;
    disposed = true;
    liveRegion.destroy();
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKeydown);
    container.classList.remove('po-host');
    modal?.classList.remove('po-modal');
    root.remove();
  };
}

function choiceMarkup(choice: OfficeChoice, key: string, uid: string): string {
  return `<div><button type="button" class="po-choice" data-po-action="${esc(key)}" data-po-focus="${esc(key)}"${choice.disabled ? ' disabled' : ''}${choice.disabled && choice.reason ? ` aria-describedby="${uid}-${esc(key)}-reason"` : ''}><span><strong>${esc(choice.label)}</strong><small>${esc(choice.detail)}</small></span>${glyph('arrow')}</button>${choice.disabled && choice.reason ? `<p class="po-reason" id="${uid}-${esc(key)}-reason">${esc(choice.reason)}</p>` : ''}</div>`;
}

/** Render only a discovered conversation. Listening and distance checks belong to the bridge. */
export function renderOverheard(
  container: HTMLElement,
  bridge: PoliticsBridge,
  clueId: string,
  options: OverheardOptions,
): () => void {
  const uid = `po-heard-${++instanceId}`;
  const root = document.createElement('section');
  root.className = 'po po-heard';
  root.setAttribute('aria-label', 'Overheard conversation');
  container.replaceChildren(root);
  const liveRegion = createLiveRegion(container);
  let disposed = false;
  let notice = '';
  let noticeBad = false;
  function render(): void {
    const clue = bridge.getSnapshot().clues.find((c) => c.id === clueId);
    if (!clue) {
      root.innerHTML = `<div class="po-empty"><span>${glyph('ear')}</span><h3>A conversation out of reach.</h3><p>Walk closer and use the Listen prompt to discover what is being said.</p>${options.onClose ? '<button type="button" class="po-button secondary" data-po-close>Back to the office</button>' : ''}</div>`;
      return;
    }
    root.innerHTML = `<header class="po-heard-heading"><span class="po-kicker">Day ${safeNumber(clue.heardDay)} · ${esc(clue.location)}</span><span class="po-heard-symbol">${glyph('ear')}</span><h3>${esc(clue.title)}</h3><p>${clue.speakers.map(esc).join(' & ')}</p></header><div class="po-heard-transcript">${transcript(clue)}</div><p class="po-saved-note">${glyph('note')}Added to your field notes.</p>${notice ? `<div class="po-notice ${noticeBad ? 'is-warning' : ''}">${esc(notice)}</div>` : ''}${clue.consequence ? `<div class="po-consequence">${glyph('check')}<div><strong>What happened next</strong><p>${esc(clue.consequence)}</p></div></div>` : ''}${!clue.resolved ? `<section class="po-heard-decisions"><span class="po-kicker">What you do with it is up to you</span><div class="po-clue-choices">${clue.choices.map((c, i) => choiceMarkup(c, String(i), uid)).join('')}</div></section>` : ''}<div class="po-heard-footer">${options.onNotebook ? '<button type="button" class="po-text-button" data-po-notebook>Open field notes ' + glyph('arrow') + '</button>' : ''}${options.onClose ? `<button type="button" class="po-button secondary" data-po-close>${clue.resolved ? 'Back to the office' : 'Think about it later'} ${glyph('arrow')}</button>` : ''}</div>`;
  }
  const onClick = (event: MouseEvent): void => {
    const button = (event.target as Element)?.closest<HTMLButtonElement>('button');
    if (!button || button.disabled || !root.contains(button) || disposed) return;
    if (button.hasAttribute('data-po-close')) {
      options.onClose?.();
      return;
    }
    if (button.hasAttribute('data-po-notebook')) {
      options.onNotebook?.();
      return;
    }
    const clue = bridge.getSnapshot().clues.find((c) => c.id === clueId);
    const index = Number(button.dataset.poAction);
    if (!clue || button.dataset.poAction === undefined || !Number.isInteger(index)) return;
    const choice = clue.choices[index];
    if (!choice || choice.disabled) return;
    const r = bridge.act({ type: 'clue', id: clue.id, choice: choice.id });
    notice = r.message || r.title;
    noticeBad = !r.ok;
    liveRegion.announce(notice);
    options.onResult(r);
    if (!disposed && container.isConnected) {
      render();
      root
        .querySelector<HTMLButtonElement>('[data-po-close], [data-po-notebook]')
        ?.focus({ preventScroll: true });
    }
  };
  root.addEventListener('click', onClick);
  render();
  return () => {
    if (disposed) return;
    disposed = true;
    liveRegion.destroy();
    root.removeEventListener('click', onClick);
    root.remove();
  };
}
