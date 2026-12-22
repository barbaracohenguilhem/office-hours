import type { ActionResult } from './simulation';
import type { Person, PersonalAction, Value, Pursuit } from './personal-life';
import { VENUE_NAMES, type EveningAction } from './after-hours';
import type { AmbitionId, EveningVenue } from './after-hours-state';
import {
  LifeBookAdapter,
  type HomeRoutineId,
  type JournalCategory,
  type LifeBookTab,
} from './life-book-adapter';
import { createLiveRegion } from './a11y-ui';
import './life-book.css';

export interface LifeBookOptions {
  initialTab?: LifeBookTab;
  venue?: EveningVenue;
  onResult: (r: ActionResult) => void;
  onStagePersonal?: (action: PersonalAction) => boolean;
  onDecorate: () => void;
  onShop: () => void;
  onSleep: () => void;
  onClose: () => void;
  onVisitVenue: (venue: EveningVenue) => void;
  onTravelArea: (area: 'home' | 'neighborhood') => void;
  onVenueChoice: (choiceId: string, venue: EveningVenue) => void;
  onVenueActivity: (activityId: string, venue: EveningVenue) => void;
  onInspectKeepsake: (person: Person) => void;
}

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const pct = (n: number, d: number): number => Math.round(Math.min(1, n / Math.max(1, d)) * 100);

const SVG: Record<string, string> = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cook: '<path d="M4 11h16a6 6 0 01-6 6h-4a6 6 0 01-6-6zM2 11h20M8 6v2M12 5v3M16 6v2"/>',
  read: '<path d="M4 5h6a3 3 0 013 3v12a2 2 0 00-2-2H4zM20 5h-6a3 3 0 00-3 3v12a2 2 0 012-2h7z"/>',
  exercise: '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 00-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 000-7.8z"/>',
  pet: '<circle cx="7.5" cy="9.5" r="1.5"/><circle cx="16.5" cy="9.5" r="1.5"/><circle cx="10" cy="6.5" r="1.5"/><circle cx="14" cy="6.5" r="1.5"/><path d="M12 12c-3 0-5 2.2-5 4.2 0 1.4 1.2 2.3 2.7 2.3 1 0 1.6-.4 2.3-.4s1.3.4 2.3.4c1.5 0 2.7-.9 2.7-2.3 0-2-2-4.2-5-4.2z"/>',
  chair: '<path d="M6 12V6a2 2 0 012-2h8a2 2 0 012 2v6M4 12h16v4H4zM6 16v4M18 16v4"/>',
  shop: '<path d="M3 9l2-6h14l2 6M4 12v9h16v-9M9 21v-7h6v7"/>',
  cafe: '<path d="M3 8h14v9a4 4 0 01-4 4H7a4 4 0 01-4-4zM17 9h2a3 3 0 010 6h-2"/>',
  bookshop: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20M4 4.5A2.5 2.5 0 016.5 2H20v20H6.5A2.5 2.5 0 014 19.5z"/>',
  park: '<path d="M12 22v-7M12 15l-5-3 5-9 5 9-5 3z"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  moon: '<path d="M21 13A9 9 0 0111 3 9 9 0 1021 13z"/>',
};

const glyph = (name: string, cls = ''): string =>
  `<svg class="${cls}" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[name] || SVG.chevron}</svg>`;

const TABS: ReadonlyArray<{ id: LifeBookTab; label: string }> = [
  { id: 'tonight', label: 'Tonight' },
  { id: 'projects', label: 'Projects & goals' },
  { id: 'people', label: 'People' },
  { id: 'story', label: 'Story & keepsakes' },
];

const FILTERS: ReadonlyArray<{ id: JournalCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'personal', label: 'Personal' },
  { id: 'people', label: 'People' },
  { id: 'work', label: 'Work' },
];

export function mountLifeBook(
  container: HTMLElement,
  adapter: LifeBookAdapter,
  options: LifeBookOptions,
): () => void {
  let tab: LifeBookTab = options.initialTab || 'tonight';
  let journalFilter: JournalCategory = 'all';
  let notice = '';
  let disposed = false;
  let actionIndex = 0;
  let actions = new Map<string, () => void>();

  const root = document.createElement('section');
  root.className = 'life-book';
  container.replaceChildren(root);
  container.classList.add('life-book-host');
  const modal = container.closest('.modal');
  modal?.classList.add('life-book-modal');
  const liveRegion = createLiveRegion(container);

  const bind = (fn: () => void): string => {
    const id = `lb-${++actionIndex}`;
    actions.set(id, fn);
    return id;
  };

  const button = (label: string, fn: () => void, reason = '', primary = false, compact = false): string =>
    `<div class="lb-control"><button type="button" class="lb-btn ${primary ? 'lb-btn-primary' : ''} ${compact ? 'lb-btn-compact' : ''}" data-lb-action="${bind(fn)}" ${reason ? 'disabled' : ''}>${esc(label)}</button>${reason ? `<small>${esc(reason)}</small>` : ''}</div>`;

  const applyResult = (r: ActionResult): void => {
    notice = r.message || r.title;
    liveRegion.announce(notice);
    options.onResult(r);
    if (!disposed) render();
  };

  const doPersonal = (action: PersonalAction): void => {
    if (options.onStagePersonal?.(action)) return;
    applyResult(adapter.performPersonal(action));
  };

  const doEvening = (action: EveningAction): void => {
    applyResult(adapter.performEvening(action));
  };

  const doRoutine = (id: HomeRoutineId): void => {
    applyResult(adapter.performHomeRoutine(id));
  };

  function tonightHTML(snap: ReturnType<LifeBookAdapter['getSnapshot']>): string {
    const t = snap.tonight;
    const isHome = snap.phase === 'home';
    const a = t.appointment;
    const atVenue = isHome && snap.area === 'neighborhood' && !!options.venue && options.venue === a?.venue;
    const petRitual = t.rituals.find((r) => r.id === 'pet');
    const extraRituals = t.rituals.filter((r) => r.id !== 'pet');
    const misoSummary = t.home.pet ? `Miso is by the window (bond ${t.home.petBond})` : 'Miso is at the shelter';

    const homeRows = [
      ...t.homeRoutines.map(
        (r) => `<button type="button" class="lb-row" data-lb-action="${bind(() => doRoutine(r.id))}" ${r.disabled ? 'disabled' : ''}>
          <span class="lb-row-left"><span class="lb-row-icon">${glyph(r.id)}</span><span class="lb-row-title">${esc(r.title)}</span></span>
          <span class="lb-row-meta">(${esc(r.done ? 'Enjoyed tonight' : r.reason || r.meta)})</span>
        </button>`,
      ),
      t.home.pet && petRitual
        ? `<button type="button" class="lb-row" data-lb-action="${bind(() => doPersonal({ type: 'ritual', id: 'pet' }))}" ${petRitual.reason ? 'disabled' : ''}>
            <span class="lb-row-left"><span class="lb-row-icon">${glyph('pet')}</span><span class="lb-row-title">Spend time with Miso</span></span>
            <span class="lb-row-meta">(${esc(petRitual.reason || '20 min · Free')})</span>
          </button>`
        : `<button type="button" class="lb-row" data-lb-action="${bind(() => doPersonal({ type: 'adopt' }))}" ${t.home.adoptReason ? 'disabled' : ''}>
            <span class="lb-row-left"><span class="lb-row-icon">${glyph('pet')}</span><span class="lb-row-title">Meet Miso at the shelter</span></span>
            <span class="lb-row-meta">(${esc(t.home.adoptReason || '30 min · $20 once')})</span>
          </button>`,
      `<button type="button" class="lb-row" data-lb-action="${bind(options.onDecorate)}">
        <span class="lb-row-left"><span class="lb-row-icon">${glyph('chair')}</span><span class="lb-row-title">Rearrange &amp; decorate</span></span>
        ${glyph('chevron', 'lb-row-chevron')}
      </button>`,
      `<button type="button" class="lb-row" data-lb-action="${bind(options.onShop)}">
        <span class="lb-row-left"><span class="lb-row-icon">${glyph('shop')}</span><span class="lb-row-title">Shop upgrades</span></span>
        ${glyph('chevron', 'lb-row-chevron')}
      </button>`,
    ].join('');

    const featuredCard = a
      ? `<div class="lb-featured-card">
          <div class="lb-featured-kicker"><span class="lb-featured-dot"></span>Evening Invitation</div>
          <h4>A promise for tonight · ${esc(VENUE_NAMES[a.venue])}</h4>
          <p class="lb-featured-sub">${esc(a.name)} has a life, too · 18:30–22:00</p>
          <p class="lb-featured-body"><strong>${esc(a.chapter.title)}</strong> — ${atVenue ? esc(a.chapter.setup) : 'One evening, one person, and something outside work.'}</p>
          ${
            atVenue
              ? `${snap.minute < 1110 ? `<div class="lb-featured-actions">${button('Wait until 18:30', () => doEvening({ type: 'wait' }), '', true)}</div>` : ''}
                 <div class="lb-choices">${a.choices
                   .map(
                     (c) => `<article class="lb-choice-card">
                       <h5>${esc(c.label)}</h5>
                       <p>${esc(c.detail)}</p>
                       <div class="lb-choice-meta">Trust ${c.trust >= 0 ? '+' : ''}${c.trust} · Closeness ${c.relation >= 0 ? '+' : ''}${c.relation} · Fulfillment ${c.fulfillment >= 0 ? '+' : ''}${c.fulfillment}${c.rivalry ? ` · Rivalry ${c.rivalry >= 0 ? '+' : ''}${c.rivalry}` : ''}</div>
                       ${button('Choose this response', () => options.onVenueChoice(c.id, a.venue), c.reason, true, true)}
                     </article>`,
                   )
                   .join('')}</div>`
              : `<div class="lb-featured-actions">
                   <button type="button" class="lb-btn lb-btn-primary lb-btn-full" data-lb-action="${bind(() => options.onVisitVenue(a.venue))}" ${isHome ? '' : 'disabled'}>
                     <span>${isHome ? `Walk to ${esc(VENUE_NAMES[a.venue])}` : 'Meet after your shift'}</span>
                     ${glyph('arrow')}
                   </button>
                 </div>`
          }
          <details class="lb-cancel-disclosure">
            <summary>Change the plan</summary>
            <p>${isHome ? 'A late cancellation costs 2 trust and 1 closeness.' : 'Giving advance notice during your shift has no relationship penalty.'} Sleeping without showing up costs 6 trust and 4 closeness.</p>
            ${button('Let them know I cannot make it', () => doEvening({ type: 'cancel' }), '', false, true)}
          </details>
        </div>`
      : `<div class="lb-featured-card">
          <div class="lb-featured-kicker"><span class="lb-featured-dot"></span>${isHome ? 'Your evening is open' : 'A life after five'}</div>
          <h4>${isHome ? 'Out in the neighborhood.' : 'Make room for tonight.'}</h4>
          <p class="lb-featured-sub">${isHome ? 'Café Afterglow, Second Chapter, and Willow Square are open. Evening time advances only when you choose an activity.' : 'Plan an evening with someone in People, or explore the neighborhood once you clock out.'}</p>
          <div class="lb-featured-actions">
            ${
              isHome
                ? `<button type="button" class="lb-btn lb-btn-primary lb-btn-full" data-lb-action="${bind(() => options.onTravelArea(snap.area === 'neighborhood' ? 'home' : 'neighborhood'))}">
                     <span>${snap.area === 'neighborhood' ? 'Return to my apartment' : 'Explore the neighborhood'}</span>
                     ${glyph('arrow')}
                   </button>`
                : `<button type="button" class="lb-btn lb-btn-primary lb-btn-full" data-lb-tab="people">
                     <span>Plan an evening in People</span>
                     ${glyph('arrow')}
                   </button>`
            }
          </div>
        </div>`;

    const venueRows = t.activities
      .map((act) => {
        const here = options.venue === act.venue && snap.area === 'neighborhood';
        if (here) {
          return `<div class="lb-ritual-item">
            <div>
              <h4>${esc(VENUE_NAMES[act.venue])} · ${esc(act.title)}</h4>
              <p>${esc(act.description)} (${act.minutes} min · ${act.cost ? `$${act.cost}` : 'Free'} · Fulfillment +${act.fulfillment})</p>
            </div>
            ${button('Spend time here', () => options.onVenueActivity(act.id, act.venue), act.reason, true, true)}
          </div>`;
        }
        return `<button type="button" class="lb-row" data-lb-action="${bind(() => options.onVisitVenue(act.venue))}" ${isHome ? '' : 'disabled'}>
          <span class="lb-row-left"><span class="lb-row-icon">${glyph(act.venue)}</span><span class="lb-row-title">${esc(VENUE_NAMES[act.venue])}</span></span>
          <span class="lb-row-meta">${isHome ? `${act.minutes} min · ${act.cost ? `$${act.cost}` : 'Free'}` : 'After shift'}</span>
          ${glyph('chevron', 'lb-row-chevron')}
        </button>`;
      })
      .join('');

    return `${
      options.venue
        ? `<div class="lb-venue-banner"><span>YOU ARE HERE · <strong>${esc(VENUE_NAMES[options.venue])}</strong></span><button type="button" class="lb-btn lb-btn-compact" data-lb-action="${bind(() => options.onTravelArea('home'))}">Return home</button></div>`
        : ''
    }<div class="lb-tonight-grid">
      <div class="lb-col">
        <div class="lb-col-head"><h3>At home</h3><span>${esc(snap.mood.name)}</span></div>
        <div class="lb-note-card">Home comfort <strong>${t.home.tidy}</strong> · Window plants <strong>${t.home.plant}</strong> · ${esc(misoSummary)}</div>
        ${t.fatigue !== null ? `<div class="lb-alert-card"><strong>Accumulated fatigue · ${t.fatigue} / 100</strong>${esc(t.recoveryNote)}</div>` : ''}
        ${t.eveningWorkNote ? `<div class="lb-alert-card">${esc(t.eveningWorkNote)}</div>` : ''}
        <div class="lb-action-rows">${homeRows}</div>
        <details class="lb-rituals-disclosure">
          <summary><span>Apartment rituals (${extraRituals.length})</span>${glyph('chevron', 'lb-row-chevron')}</summary>
          <div class="lb-rituals-list">
            ${extraRituals
              .map(
                (r) => `<div class="lb-ritual-item">
                  <div>
                    <h4>${esc(r.title)}</h4>
                    <p>${esc(r.detail)} · ${r.minutes} min · Free</p>
                  </div>
                  ${button(r.done ? 'Enjoyed' : 'Make time', () => doPersonal({ type: 'ritual', id: r.id }), r.reason, false, true)}
                </div>`,
              )
              .join('')}
          </div>
        </details>
        <p class="lb-sleep-note">Sleep preview: ${esc(t.sleepPreview)}</p>
      </div>
      <div class="lb-col">
        <div class="lb-col-head"><h3>Out tonight</h3><span>Neighborhood</span></div>
        ${featuredCard}
        <div class="lb-action-rows">${venueRows}</div>
      </div>
    </div>`;
  }

  function projectsHTML(snap: ReturnType<LifeBookAdapter['getSnapshot']>): string {
    const p = snap.projects;
    const activeAmbition = p.ambitions[p.ambition];

    return `
      <section class="lb-section">
        <div class="lb-section-head"><h3>Personal projects</h3><span>4 chapters · 40 min · no deadlines</span></div>
        <p class="lb-section-intro">Small beginnings that belong to you. Progress stays whenever you return.</p>
        <div class="lb-projects-grid">
          ${p.personalProjects
            .map((proj) => {
              const st = proj.state;
              return `<article class="lb-project-card">
                <span class="lb-kicker">${st?.stage === 4 ? 'MADE BY YOU' : st ? `CHAPTER ${st.stage + 1} OF 4` : 'A POSSIBLE BEGINNING'}</span>
                <h4>${esc(proj.name)}</h4>
                <p>${esc(proj.description)}</p>
                ${
                  st
                    ? `<ol class="lb-chapters">${proj.stages
                        .map(
                          (name, i) =>
                            `<li class="${i < st.stage ? 'is-complete' : i === st.stage ? 'is-current' : ''}"><span>${i < st.stage ? '✓' : i + 1}</span>${esc(name)}</li>`,
                        )
                        .join('')}</ol>
                      ${
                        st.stage < 4
                          ? `<div class="lb-dir-choices" role="group" aria-label="Direction for ${esc(proj.name)}">${proj.directions
                              .map(
                                (choice) =>
                                  `<button type="button" data-lb-action="${bind(() => doPersonal({ type: 'direction', id: proj.id as Pursuit, choice }))}" aria-pressed="${st.direction === choice}">${esc(choice)}</button>`,
                              )
                              .join('')}</div>
                             <p>${st.sessions} / 2 sessions in this chapter · ${st.total} sessions altogether</p>
                             ${button(proj.practicedTonight ? 'A good session tonight' : 'Give it 40 minutes', () => doPersonal({ type: 'practice', id: proj.id as Pursuit }), proj.practiceReason, true, true)}`
                          : `<p>${esc(proj.outcomes[st.direction === proj.directions[1] ? 1 : 0])}</p>
                             ${
                               st.sharedWith
                                 ? `<span class="lb-answer-note">Shared · Day ${st.completed}</span>`
                                 : `${button(`Share with ${proj.personName}`, () => doPersonal({ type: 'share', id: proj.id as Pursuit, person: proj.person }), proj.shareReason, true, true)}
                                    ${button('Share with the neighbourhood', () => doPersonal({ type: 'share', id: proj.id as Pursuit, person: 'neighbours' }), proj.shareReason, false, true)}`
                             }`
                      }`
                    : button('Start this small project', () => doPersonal({ type: 'start', id: proj.id as Pursuit }), '', true, true)
                }
              </article>`;
            })
            .join('')}
        </div>
      </section>

      <section class="lb-section">
        <div class="lb-section-head"><h3>Personal ambition &amp; milestones</h3><span>Keepsakes appear at home</span></div>
        <div class="lb-pill-group" role="group" aria-label="Personal ambition">
          ${Object.values(p.ambitions)
            .map(
              (amb) =>
                `<button type="button" class="lb-pill" data-lb-action="${bind(() => doEvening({ type: 'ambition', id: amb.id as AmbitionId }))}" aria-pressed="${p.ambition === amb.id}">${esc(amb.title)}</button>`,
            )
            .join('')}
        </div>
        <p class="lb-section-intro">${esc(activeAmbition.description)}</p>
        <div class="lb-stats-strip">
          <div><strong>${p.fulfillment}<small>/100</small></strong><span>Fulfillment</span></div>
          <div><strong>${p.practice}</strong><span>Studio evenings</span></div>
          <div><strong>${p.kept}</strong><span>Promises kept</span></div>
        </div>
        <div class="lb-milestone-list">
          ${p.milestones
            .map(
              (m) => `<article class="lb-milestone ${m.claimed ? 'is-earned' : ''}">
                <span class="lb-step-num">0${m.index + 1}</span>
                <div>
                  <h4>${esc(activeAmbition.milestones[m.index].title)}</h4>
                  <p>${esc(m.detail)}</p>
                  <div class="lb-progress" role="progressbar" aria-label="${esc(activeAmbition.milestones[m.index].title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct(m.progress, m.target)}"><i style="width:${pct(m.progress, m.target)}%"></i></div>
                </div>
                ${button(
                  m.claimed ? 'Part of your story' : m.ready ? 'Keep this moment' : 'In progress',
                  () => doEvening({ type: 'claim', id: m.id }),
                  m.claimed ? 'Already earned.' : m.ready ? '' : 'Keep going to unlock.',
                  m.ready,
                  true,
                )}
              </article>`,
            )
            .join('')}
        </div>
      </section>

      <section class="lb-section">
        <div class="lb-fund-card">
          <div>
            <span class="lb-kicker">A LITTLE ROOM TO CHOOSE</span>
            <h4>Your personal fund</h4>
            <p>Your own money set aside, not an expense. Withdraw it whenever you need it.</p>
          </div>
          <div class="lb-fund-balance">
            <strong>$${p.reserve}</strong>
            <small>$${p.money} in your wallet</small>
          </div>
          <div class="lb-fund-actions">
            ${button('Set aside $25', () => doEvening({ type: 'reserve', amount: 25 }), p.money < 25 ? 'Needs $25.' : '', false, true)}
            ${button('Set aside $50', () => doEvening({ type: 'reserve', amount: 50 }), p.money < 50 ? 'Needs $50.' : '', false, true)}
            ${button('Withdraw $25', () => doEvening({ type: 'reserve', amount: -25 }), p.reserve < 25 ? 'The fund needs $25.' : '', false, true)}
          </div>
        </div>
      </section>

      <section class="lb-section">
        <div class="lb-section-head"><h3>Inner world &amp; direction</h3><span>${esc(snap.weather)}</span></div>
        <div class="lb-needs-grid">
          ${p.needs
            .map(
              (n) => `<article class="lb-need-card">
                <div><span>${esc(n.title)}</span><span>${n.value}</span></div>
                <div class="lb-progress" role="progressbar" aria-label="${esc(n.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n.value}"><i style="width:${n.value}%"></i></div>
                <small>${esc(n.detail)}</small>
              </article>`,
            )
            .join('')}
        </div>
        <div class="lb-values-grid" role="group" aria-label="What matters to you lately">
          ${p.values
            .map(
              (v) => `<button type="button" class="lb-value-btn" data-lb-action="${bind(() => doPersonal({ type: 'value', id: v.id as Value }))}" aria-pressed="${p.value === v.id}">
                <strong>${esc(v.name)}</strong>
                <small>${esc(v.detail)}</small>
              </button>`,
            )
            .join('')}
        </div>
      </section>
    `;
  }

  function peopleHTML(snap: ReturnType<LifeBookAdapter['getSnapshot']>): string {
    const pe = snap.people;
    return `
      <section class="lb-section">
        <div class="lb-section-head"><h3>Your phone</h3><span>${pe.unreadCount ? `${pe.unreadCount} waiting` : 'Caught up'}</span></div>
        <div class="lb-messages-list">
          ${
            pe.messages.length
              ? pe.messages
                  .map(
                    (m) => `<article class="lb-message-card">
                      <span class="lb-kicker">${esc(m.from)} · DAY ${m.day}</span>
                      <h4>${esc(m.title)}</h4>
                      <p>${esc(m.body)}</p>
                      ${
                        m.answered
                          ? `<span class="lb-answer-note">${
                              m.answered === 'now'
                                ? 'You made time to talk.'
                                : m.answered === 'tomorrow'
                                  ? 'You sent a voice note. A reply follows tomorrow.'
                                  : 'You asked for a quiet evening. They understood.'
                            }</span>`
                          : `<div class="lb-message-actions">
                              ${button('Talk now · 20 min', () => doPersonal({ type: 'message', id: m.id, choice: 'now' }), pe.messageNowReason, true, true)}
                              ${button('Send a voice note', () => doPersonal({ type: 'message', id: m.id, choice: 'tomorrow' }), '', false, true)}
                              ${button('Ask for a quiet evening', () => doPersonal({ type: 'message', id: m.id, choice: 'boundary' }), '', false, true)}
                            </div>`
                      }
                    </article>`,
                  )
                  .join('')
              : '<div class="lb-empty">No messages yet. New notes arrive as the week unfolds.</div>'
          }
        </div>
      </section>

      <section class="lb-section">
        <div class="lb-section-head"><h3>Lives beside yours</h3><span>Turning points &amp; evening plans</span></div>
        <div class="lb-cast-grid">
          ${pe.cast
            .map(
              (person) => `<article class="lb-person-card">
                <div class="lb-person-head">
                  <span class="lb-avatar" style="background:${esc(person.color)}">${esc(person.name[0])}</span>
                  <div>
                    <h4>${esc(person.name)}</h4>
                    <small>${esc(person.statusLabel)} · ${person.supportCount} times you were there</small>
                  </div>
                </div>
                <div class="lb-person-stats">
                  <span>Trust <strong>${person.trust}</strong></span>
                  <span>Closeness <strong>${person.relation}</strong></span>
                  ${person.nextEveningVenueName ? `<span>Meets at <strong>${esc(person.nextEveningVenueName)}</strong></span>` : ''}
                </div>
                <div class="lb-person-block">
                  <span class="lb-kicker">TURNING POINT</span>
                  <h5>${esc(person.turningPointTitle)}</h5>
                  <p>${esc(person.turningPointSetup)}</p>
                  ${
                    person.personalChapter < 3
                      ? button('Make space for this conversation · 30 min', () => doPersonal({ type: 'support', person: person.id }), person.supportReason, false, true)
                      : '<small>Turning points complete.</small>'
                  }
                </div>
                <div class="lb-person-block">
                  <span class="lb-kicker">EVENING INVITATION</span>
                  <h5>${esc(person.nextEveningTitle)}</h5>
                  ${button(
                    person.eveningChapters >= 3 ? 'Evening story shared' : `Invite ${person.name}`,
                    () => doEvening({ type: 'invite', npcId: person.id }),
                    person.inviteReason,
                    person.eveningChapters < 3 && !person.inviteReason,
                    true,
                  )}
                </div>
                <details class="lb-person-history">
                  <summary>Shared history (${person.sharedMemories.length})</summary>
                  ${
                    person.sharedMemories.length
                      ? person.sharedMemories
                          .map((m) => `<p><strong>Day ${m.day} · ${esc(m.title)}</strong><br>${esc(m.body)}</p>`)
                          .join('')
                      : '<p>You are still getting to know each other.</p>'
                  }
                </details>
              </article>`,
            )
            .join('')}
        </div>
      </section>

      ${
        pe.pending.length
          ? `<section class="lb-section">
               <div class="lb-section-head"><h3>Threads that continue tomorrow</h3></div>
               <div class="lb-note-card">${pe.pending.map((item) => `<div><strong>Day ${item.due}</strong> · ${esc(item.title)}</div>`).join('')}</div>
             </section>`
          : ''
      }
    `;
  }

  function storyHTML(snap: ReturnType<LifeBookAdapter['getSnapshot']>): string {
    const keepsakes = snap.story.keepsakes;
    const entries = adapter.getJournal(journalFilter);
    const canInspectWindowsill = snap.phase === 'home' && snap.area === 'home';

    return `
      <section class="lb-section">
        <div class="lb-section-head"><h3>Keepsakes</h3><span>${keepsakes.length} collected</span></div>
        <p class="lb-section-intro">Objects on your windowsill and mementos on your apartment wall, gathered in one shelf.</p>
        ${
          keepsakes.length
            ? `<div class="lb-keepsake-grid">${keepsakes
                .map((k) => {
                  if (k.kind === 'windowsill' && k.person && canInspectWindowsill) {
                    const who = k.person;
                    return `<button type="button" class="lb-keepsake-card is-clickable" data-lb-action="${bind(() => options.onInspectKeepsake(who))}">
                      <small>${esc(k.subtitle)}</small>
                      <h4>${esc(k.title)}</h4>
                      <p>${esc(k.detail)}</p>
                    </button>`;
                  }
                  return `<article class="lb-keepsake-card">
                    <small>${esc(k.subtitle)}</small>
                    <h4>${esc(k.title)}</h4>
                    <p>${esc(k.detail)}</p>
                  </article>`;
                })
                .join('')}</div>`
            : '<div class="lb-empty">No keepsakes yet. Share a moment with a colleague or finish a personal milestone to bring one home.</div>'
        }
      </section>

      <section class="lb-section">
        <div class="lb-section-head"><h3>Your story</h3><span>${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}</span></div>
        <div class="lb-pill-group" role="group" aria-label="Filter story entries">
          ${FILTERS.map(
            (f) =>
              `<button type="button" class="lb-pill" data-lb-filter="${f.id}" aria-pressed="${journalFilter === f.id}">${esc(f.label)}</button>`,
          ).join('')}
        </div>
        ${
          entries.length
            ? `<div class="lb-timeline">${entries
                .map(
                  (e) => `<article class="lb-timeline-item">
                    <div class="lb-timeline-day">DAY ${String(e.day).padStart(2, '0')}<small>${esc(e.sourceLabel)}</small></div>
                    <div>
                      <h4>${esc(e.title)}</h4>
                      <p>${esc(e.body)}</p>
                    </div>
                  </article>`,
                )
                .join('')}</div>`
            : '<div class="lb-empty">Nothing recorded in this category yet.</div>'
        }
      </section>
    `;
  }

  function render(): void {
    if (disposed) return;
    const scroll = container.scrollTop;
    actions = new Map();
    actionIndex = 0;
    const snap = adapter.getSnapshot(options.venue);
    const isHome = snap.phase === 'home';

    root.innerHTML = `
      <div class="lb-header-meta">
        <span>${isHome ? (snap.area === 'neighborhood' ? 'Neighborhood · Off the clock' : 'Apartment · Off the clock') : 'Meridian Studio · Workday'}</span>
        <span class="lb-clock">${glyph('clock')}${esc(snap.time)}</span>
      </div>
      <div class="lb-accent-rule" aria-hidden="true"></div>
      <nav class="lb-tabs" role="tablist" aria-label="Evening Notebook Tabs">
        ${TABS.map(
          (t) => `<button type="button" class="lb-tab" role="tab" id="lb-tab-${t.id}" aria-controls="lb-panel" aria-selected="${tab === t.id}" tabindex="${tab === t.id ? 0 : -1}" data-lb-tab="${t.id}">
            ${esc(t.label)}${t.id === 'people' && snap.people.unreadCount ? `<span class="lb-tab-badge">${snap.people.unreadCount}</span>` : ''}
          </button>`,
        ).join('')}
      </nav>
      ${notice ? `<p class="lb-notice">${esc(notice)}</p>` : ''}
      <div class="lb-panel" role="tabpanel" id="lb-panel" aria-labelledby="lb-tab-${tab}" tabindex="0">
        ${tab === 'tonight' ? tonightHTML(snap) : tab === 'projects' ? projectsHTML(snap) : tab === 'people' ? peopleHTML(snap) : storyHTML(snap)}
      </div>
      <footer class="lb-footer">
        <button type="button" class="lb-btn" data-lb-action="${bind(options.onClose)}">${isHome ? 'Enjoy my space' : 'Back to the office'}</button>
        ${
          isHome
            ? `<button type="button" class="lb-btn lb-btn-primary" data-lb-action="${bind(options.onSleep)}">${glyph('moon')}<span>${snap.day === 5 ? 'Finish the week' : 'Get some sleep'}</span></button>`
            : ''
        }
      </footer>
    `;
    container.scrollTop = scroll;
  }

  function onClick(event: MouseEvent): void {
    const btn = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!btn || btn.disabled || !root.contains(btn)) return;
    if (btn.dataset.lbTab) {
      tab = btn.dataset.lbTab as LifeBookTab;
      notice = '';
      liveRegion.clear();
      render();
      root.querySelector<HTMLButtonElement>(`[data-lb-tab="${tab}"]`)?.focus();
      container.scrollTop = 0;
      return;
    }
    if (btn.dataset.lbFilter) {
      journalFilter = btn.dataset.lbFilter as JournalCategory;
      render();
      root.querySelector<HTMLButtonElement>(`[data-lb-filter="${journalFilter}"]`)?.focus();
      return;
    }
    actions.get(btn.dataset.lbAction || '')?.();
  }

  function onKeydown(event: KeyboardEvent): void {
    if ((event.target as HTMLElement).getAttribute('role') !== 'tab') return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const order = TABS.map((t) => t.id);
    const idx = order.indexOf(tab);
    tab =
      event.key === 'Home'
        ? order[0]
        : event.key === 'End'
          ? order[order.length - 1]
          : order[(idx + (event.key === 'ArrowLeft' ? order.length - 1 : 1)) % order.length];
    notice = '';
    liveRegion.clear();
    render();
    root.querySelector<HTMLButtonElement>(`[data-lb-tab="${tab}"]`)?.focus();
    container.scrollTop = 0;
  }

  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeydown);
  render();

  return () => {
    disposed = true;
    liveRegion.destroy();
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKeydown);
    container.classList.remove('life-book-host');
    modal?.classList.remove('life-book-modal');
    root.remove();
  };
}
