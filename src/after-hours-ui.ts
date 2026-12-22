import { createLiveRegion } from './a11y-ui';
import { type AfterHours, type EveningAction, VENUE_NAMES } from './after-hours';
import type { AmbitionId, EveningVenue } from './after-hours-state';
import './after-hours.css';

type Tab = 'tonight' | 'ambitions' | 'memories';
interface Options {
  initialTab?: Tab;
  venue?: EveningVenue;
  onResult: (r: ReturnType<AfterHours['act']>) => void;
  onVisit: (venue: EveningVenue) => void;
  onTravel: (area: 'home' | 'neighborhood') => void;
  onChoice: (id: string, venue: EveningVenue) => void;
  onActivity: (id: string, venue: EveningVenue) => void;
  onClose: () => void;
}
const esc = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const pct = (n: number, d: number) => Math.round(Math.min(1, n / Math.max(1, d)) * 100);
const venueLetter: Record<EveningVenue, string> = { cafe: '01', bookshop: '02', park: '03' };
export function mountAfterHours(container: HTMLElement, bridge: AfterHours, options: Options) {
  const root = document.createElement('section');
  root.className = 'evening-book';
  container.replaceChildren(root);
  container.classList.add('evening-host');
  const modal = container.closest('.modal');
  modal?.classList.add('evening-modal');
  const liveRegion = createLiveRegion(container);
  let tab: Tab = options.initialTab || 'tonight',
    disposed = false,
    notice = '';
  let actions = new Map<string, () => void>();
  let index = 0;
  const bind = (fn: () => void) => {
    const id = `ev-${++index}`;
    actions.set(id, fn);
    return id;
  };
  const button = (label: string, fn: () => void, reason = '', primary = false) =>
    `<div class="ev-control"><button class="ev-button ${primary ? 'ev-primary' : ''}" data-ev-action="${bind(fn)}" ${reason ? 'disabled' : ''}>${esc(label)}</button>${reason ? `<small>${esc(reason)}</small>` : ''}</div>`;
  const act = (a: EveningAction) => {
    const r = bridge.act(a);
    notice = r.message;
    liveRegion.announce(notice);
    options.onResult(r);
    if (!disposed) render();
  };
  function tonight() {
    const s = bridge.getSnapshot(),
      a = s.appointment,
      home = s.phase === 'home',
      atVenue = home && s.area === 'neighborhood' && options.venue === a?.venue;
    const plan = a
      ? `<article class="ev-plan"><div class="ev-overline">A promise for tonight · ${esc(VENUE_NAMES[a.venue])}</div><div class="ev-plan-head"><h3>${esc(a.name)} has a life, too.</h3><span>18:30–22:00</span></div><h4>${esc(a.chapter.title)}</h4><p>${atVenue ? esc(a.chapter.setup) : 'One evening, one person, and something that has nothing to do with a status update. Each response shows the time and money it needs.'}</p>${atVenue ? `${s.minute < 1110 ? button('Wait until 18:30', () => act({ type: 'wait' }), '', true) : ''}<div class="ev-choices">${a.choices.map((c) => `<article><h4>${esc(c.label)}</h4><p>${esc(c.detail)}</p><div class="ev-consequence">Trust ${c.trust >= 0 ? '+' : ''}${c.trust} · Closeness ${c.relation >= 0 ? '+' : ''}${c.relation} · Fulfillment ${c.fulfillment >= 0 ? '+' : ''}${c.fulfillment}${c.rivalry ? ` · Rivalry ${c.rivalry >= 0 ? '+' : ''}${c.rivalry}` : ''}</div>${button('Choose this response', () => options.onChoice(c.id, a.venue), c.reason)}</article>`).join('')}</div>` : button(home ? `Walk to ${VENUE_NAMES[a.venue]}` : 'Meet after your shift', () => options.onVisit(a.venue), home ? '' : 'Clock out, review your day and head home first.', true)}<details class="ev-disclosure"><summary>Change the plan</summary><p>${home ? 'A late cancellation costs 2 trust and 1 closeness.' : 'Giving advance notice during your shift has no relationship penalty.'} Sleeping without showing up costs 6 trust and 4 closeness.</p>${button('Let them know I cannot make it', () => act({ type: 'cancel' }))}</details></article>`
      : `<div class="ev-intro"><span class="ev-overline">${home ? 'Your evening is open' : 'A life after five'}</span><h3>${home ? 'The rest of your day.' : 'Make room for something else.'}</h3><p>${home ? 'Take a walk. Make something. Ask someone to stay for a while. Your evening clock advances only when you choose an activity.' : 'Plan one evening with a colleague, or keep the time for yourself. The neighborhood opens after your shift.'}</p></div>`;
    return `${options.venue ? `<div class="ev-location"><span class="ev-overline">YOU ARE HERE</span><strong>${esc(VENUE_NAMES[options.venue])}</strong></div>` : ''}${plan}<div class="ev-section-title"><h3>People, after work</h3><span>Four lives beside yours</span></div><div class="ev-people">${s.people.map((p) => `<article class="ev-person"><span class="ev-avatar" style="--person:${p.color}">${esc(p.name[0])}</span><div><div class="ev-person-line"><h4>${esc(p.name)}</h4><span>${p.chapters} / 3 chapters</span></div><p>${p.next ? esc(p.next.title) : 'You know the person behind the job.'}</p><small>Trust ${p.trust} · Closeness ${p.relation}${p.next ? ` · ${esc(VENUE_NAMES[p.next.venue])}` : ''}</small></div>${button(p.chapters === 3 ? 'Story shared' : `Invite ${p.name}`, () => act({ type: 'invite', npcId: p.id }), p.reason)}</article>`).join('')}</div><div class="ev-section-title"><h3>Somewhere to go</h3><span>10 minutes from home</span></div><div class="ev-places">${s.activities.map((a) => `<article class="ev-place ${options.venue === a.venue ? 'is-here' : ''}"><span class="ev-place-number">${venueLetter[a.venue]}</span><div class="ev-overline">${esc(VENUE_NAMES[a.venue])}</div><h4>${esc(a.title)}</h4><p>${esc(a.description)}</p><div class="ev-place-cost">${a.minutes} min · ${a.cost ? `$${a.cost}` : 'Free'} · Fulfillment +${a.fulfillment}</div>${options.venue === a.venue && s.area === 'neighborhood' ? button('Spend time here', () => options.onActivity(a.id, a.venue), a.reason, true) : button(`Walk to ${VENUE_NAMES[a.venue]}`, () => options.onVisit(a.venue), home ? '' : 'Opens after your shift.')}</article>`).join('')}</div>${home ? `<div class="ev-bottom-actions">${button(s.area === 'neighborhood' ? 'Go back to my apartment' : 'Explore the neighborhood', () => options.onTravel(s.area === 'neighborhood' ? 'home' : 'neighborhood'))}${button('Back to the world', options.onClose)}</div>` : ''}`;
  }
  function ambitions() {
    const s = bridge.getSnapshot(),
      a = s.ambitions[s.ambition];
    return `<div class="ev-intro"><span class="ev-overline">You are more than your job title</span><h3>Build a life you recognize.</h3><p>Choose a direction. Changing it keeps your progress. Milestones leave keepsakes in your apartment.</p></div><div class="ev-ambition-switch" role="group" aria-label="Personal ambition">${Object.values(
      s.ambitions,
    )
      .map(
        (a) =>
          `<button data-ev-action="${bind(() => act({ type: 'ambition', id: a.id as AmbitionId }))}" aria-pressed="${s.ambition === a.id}">${esc(a.title)}</button>`,
      )
      .join(
        '',
      )}</div><div class="ev-ambition-heading"><h3>${esc(a.title)}</h3><p>${esc(a.description)}</p></div><div class="ev-life-stats"><div><strong>${s.fulfillment}<small>/100</small></strong><span>Fulfillment</span></div><div><strong>${s.practice}</strong><span>Studio evenings</span></div><div><strong>${s.kept}</strong><span>Promises kept</span></div></div><div class="ev-milestones">${s.milestones.map((m) => `<article class="${m.claimed ? 'is-earned' : ''}"><span class="ev-step">0${m.index + 1}</span><div><h4>${esc(a.milestones[m.index].title)}</h4><p>${esc(m.detail)}</p><div class="ev-progress" role="progressbar" aria-label="${esc(a.milestones[m.index].title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct(m.progress, m.target)}"><i style="width:${pct(m.progress, m.target)}%"></i></div></div>${button(m.claimed ? 'Part of your story' : m.ready ? 'Keep this moment' : 'In progress', () => act({ type: 'claim', id: m.id }), m.claimed ? 'Already earned.' : m.ready ? '' : 'Keep going; the milestone will become available.')}</article>`).join('')}</div><section class="ev-fund"><div><span class="ev-overline">A little room to choose</span><h3>Your personal fund</h3><p>This is your own money set aside, not an expense. Withdraw it when you need it.</p></div><strong>$${s.reserve}<small>$${s.money} in your wallet</small></strong><div class="ev-fund-actions">${button('Set aside $25', () => act({ type: 'reserve', amount: 25 }), s.money < 25 ? 'Needs $25.' : '')}${button('Set aside $50', () => act({ type: 'reserve', amount: 50 }), s.money < 50 ? 'Needs $50.' : '')}${button('Withdraw $25', () => act({ type: 'reserve', amount: -25 }), s.reserve < 25 ? 'The fund needs $25.' : '')}</div></section>`;
  }
  function memories() {
    const s = bridge.getSnapshot(),
      names = { maya: 'Maya', theo: 'Theo', jules: 'Jules', leon: 'Leon' };
    return `<div class="ev-intro"><span class="ev-overline">The things that stay</span><h3>Not everything fits on a résumé.</h3><p>Your choices become shared history. Earned keepsakes appear on the wall at home.</p></div><div class="ev-keepsakes">${
      s.mementos.length
        ? s.mementos
            .map((id) => {
              const [k, n] = id.split('-');
              const name =
                k === 'friend'
                  ? `${names[n as keyof typeof names]}’s keepsake`
                  : s.ambitions[k as AmbitionId]?.milestones[Number(n)]?.title;
              return `<span>${esc(name || 'A personal milestone')}</span>`;
            })
            .join('')
        : '<p>No keepsakes yet. Finish a story or a personal milestone to bring one home.</p>'
    }</div><div class="ev-memory-list">${
      s.memories.length
        ? [...s.memories]
            .reverse()
            .map(
              (m) =>
                `<article><span>DAY ${m.day}</span><div><h4>${esc(m.title)}</h4><p>${esc(m.body)}</p></div></article>`,
            )
            .join('')
        : '<p>Your first evening is still unwritten.</p>'
    }</div>`;
  }
  function render() {
    if (disposed) return;
    const scroll = container.scrollTop;
    actions = new Map();
    index = 0;
    root.innerHTML = `<nav class="ev-tabs" role="tablist" aria-label="Life notebook">${(
      [
        ['tonight', 'Tonight'],
        ['ambitions', 'Your life'],
        ['memories', 'Memories'],
      ] as const
    )
      .map(
        ([id, label]) =>
          `<button role="tab" data-ev-tab="${id}" aria-selected="${tab === id}" tabindex="${tab === id ? 0 : -1}">${label}</button>`,
      )
      .join(
        '',
      )}</nav>${notice ? `<p class="ev-notice">${esc(notice)}</p>` : ''}<div class="ev-body" role="tabpanel" tabindex="0" aria-label="${tab === 'tonight' ? 'Tonight' : tab === 'ambitions' ? 'Your life' : 'Memories'}">${tab === 'tonight' ? tonight() : tab === 'ambitions' ? ambitions() : memories()}</div>`;
    container.scrollTop = scroll;
  }
  function click(e: MouseEvent) {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b || b.disabled || !root.contains(b)) return;
    if (b.dataset.evTab) {
      tab = b.dataset.evTab as Tab;
      notice = '';
      liveRegion.clear();
      render();
      root.querySelector<HTMLButtonElement>(`[data-ev-tab="${tab}"]`)?.focus();
      container.scrollTop = 0;
    } else actions.get(b.dataset.evAction || '')?.();
  }
  function key(e: KeyboardEvent) {
    if (
      (e.target as HTMLElement).getAttribute('role') !== 'tab' ||
      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    const tabs: Tab[] = ['tonight', 'ambitions', 'memories'];
    tab =
      e.key === 'Home'
        ? 'tonight'
        : e.key === 'End'
          ? 'memories'
          : tabs[(tabs.indexOf(tab) + (e.key === 'ArrowLeft' ? 2 : 1)) % 3];
    notice = '';
    liveRegion.clear();
    render();
    root.querySelector<HTMLButtonElement>(`[data-ev-tab="${tab}"]`)?.focus();
  }
  root.addEventListener('click', click);
  root.addEventListener('keydown', key);
  render();
  return () => {
    disposed = true;
    liveRegion.destroy();
    root.removeEventListener('click', click);
    root.removeEventListener('keydown', key);
    container.classList.remove('evening-host');
    modal?.classList.remove('evening-modal');
    root.remove();
  };
}
