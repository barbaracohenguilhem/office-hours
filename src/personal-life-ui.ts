import { createLiveRegion } from './a11y-ui';
import {
  LIFE_ACTIONS,
  NPC_LIVES,
  PEOPLE,
  type PersonalAction,
  type PersonalLife,
  PROJECTS,
  type Pursuit,
  VALUES,
  type Value,
} from './personal-life';
import type { ActionResult } from './simulation';
import './personal-life.css';

const esc = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
type Tab = 'today' | 'pursuits' | 'people' | 'memories';
export function mountPersonalLife(
  host: HTMLElement,
  life: PersonalLife,
  onResult: (r: ActionResult) => void,
  onEvening: () => void,
  initial: Tab = 'today',
  perform?: (action: PersonalAction) => boolean,
) {
  let tab = initial,
    notice = '',
    disposed = false,
    index = 0;
  let handlers = new Map<string, () => void>();
  const root = document.createElement('section');
  root.className = 'personal-book';
  host.replaceChildren(root);
  const liveRegion = createLiveRegion(host);
  const bind = (fn: () => void) => {
    const id = String(++index);
    handlers.set(id, fn);
    return id;
  };
  const button = (label: string, fn: () => void, reason = '', primary = false) =>
    `<div class="personal-control"><button class="${primary ? 'primary' : 'secondary'}" data-personal="${bind(fn)}" ${reason ? 'disabled' : ''}>${esc(label)}</button>${reason ? `<small>${esc(reason)}</small>` : ''}</div>`;
  const act = (action: PersonalAction) => {
    if (perform?.(action)) return;
    const r = life.act(action);
    notice = r.message;
    liveRegion.announce(notice);
    onResult(r);
    if (!disposed) draw();
  };
  function today() {
    const d = life.data,
      m = life.mood;
    const needs = [
      ['novelty', 'New experiences', 'A walk, a new detail, an experiment.'],
      ['belonging', 'Feeling connected', 'People who know you beyond work.'],
      ['purpose', 'Something of your own', 'Progress that does not belong to an employer.'],
      ['comfort', 'Feeling at home', 'Small rituals and a place to land.'],
    ] as const;
    const rhythms = Object.entries(d.habits)
      .filter(([, h]) => h.total > 0)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 4);
    return `<div class="personal-opening"><span class="eyebrow">DAY ${d.day} · ${esc(d.weather)}</span><h3>${esc(m.name)}.</h3><blockquote>“${esc(m.thought)}”</blockquote><p>There is no perfect life to complete. Make room for what feels like you.</p></div><div class="personal-needs">${needs.map(([id, title, detail]) => `<article><div><strong>${title}</strong><span>${Math.round(d.needs[id])}</span></div><div class="personal-track" role="progressbar" aria-label="${title}" aria-valuenow="${Math.round(d.needs[id])}" aria-valuemin="0" aria-valuemax="100"><i style="width:${d.needs[id]}%"></i></div><small>${detail}</small></article>`).join('')}</div><section class="personal-section"><h3>What matters to you lately?</h3><p>A direction can change. Your history stays.</p><div class="personal-values">${Object.entries(
      VALUES,
    )
      .map(
        ([id, v]) =>
          `<button aria-pressed="${d.value === id}" data-personal="${bind(() => act({ type: 'value', id: id as Value }))}"><strong>${v.name}</strong><small>${v.detail}</small></button>`,
      )
      .join(
        '',
      )}</div></section><section class="personal-section"><div class="personal-section-line"><h3>An evening that belongs to you</h3>${button('Plans & places', onEvening)}</div><div class="personal-rituals">${Object.entries(
      LIFE_ACTIONS,
    )
      .filter(([id]) => id !== 'pet' || d.home.pet)
      .map(
        ([id, a]) =>
          `<article><h4>${a.title}</h4><p>${a.detail}</p><span class="personal-meta">${a.minutes} min · Free</span>${button(d.actions.includes(id) ? 'Enjoyed tonight' : 'Make time', () => act({ type: 'ritual', id: id as keyof typeof LIFE_ACTIONS }), d.actions.includes(id) ? 'Tomorrow is another evening.' : life.reason(a.minutes))}</article>`,
      )
      .join(
        '',
      )}</div></section><section class="personal-home"><div><span class="eyebrow">YOUR APARTMENT</span><h3>${d.home.pet ? 'A place for you and Miso.' : 'A place to arrive.'}</h3><p>Home comfort ${Math.round(d.home.tidy)} · Window plants ${Math.round(d.home.plant)}${d.home.pet ? ` · Miso’s bond ${Math.round(d.home.petBond)}` : ''}</p><p>These are traces of your routine. They never charge you a fee or stop your day.</p>${!d.home.pet ? button('Meet Miso at the shelter', () => act({ type: 'adopt' }), life.reason(30, 20)) : ''}${!d.home.pet ? '<small>30 min · $20 once · Supplies included</small>' : ''}</div><div class="personal-sleep"><span class="eyebrow">WHEN YOU TURN IN</span><strong>${life.sleepPreview}</strong><small>Last night: ${d.sleep.hours.toFixed(1)} hours. ${esc(d.sleep.quality)}.</small></div></section>${rhythms.length ? `<section class="personal-section"><h3>The rhythms you are building</h3><div class="personal-habits">${rhythms.map(([id, h]) => `<span><strong>${esc(id === 'project' ? 'Making something' : id === 'support' ? 'Showing up for people' : id === 'care' ? 'Caring for home' : id)}</strong><small>${h.total} days chosen · ${h.streak} in your current rhythm</small></span>`).join('')}</div><p>Three days of a ritual add a little comfort. A missed day keeps everything you have learned.</p></section>` : ''}`;
  }
  function pursuits() {
    const d = life.data;
    return `<div class="personal-opening"><span class="eyebrow">YOURS, EVEN WHEN WORK IS BUSY</span><h3>Small beginnings. Real things.</h3><p>Each project has four chapters and two sessions per chapter. Forty minutes at a time. No deadlines, no lost progress.</p></div><div class="personal-projects">${(
      Object.entries(PROJECTS) as [Pursuit, (typeof PROJECTS)[Pursuit]][]
    )
      .map(([id, def]) => {
        const p = d.projects.find((p) => p.id === id);
        return `<article class="personal-project"><span class="personal-meta">${p?.stage === 4 ? 'MADE BY YOU' : p ? `CHAPTER ${p.stage + 1} OF 4` : 'A POSSIBLE BEGINNING'}</span><h3>${def.name}</h3><p>${def.description}</p>${p ? `<ol class="personal-chapters">${def.stages.map((name, i) => `<li class="${i < p.stage ? 'complete' : i === p.stage ? 'current' : ''}"><span>${i < p.stage ? '✓' : i + 1}</span>${name}</li>`).join('')}</ol>${p.stage < 4 ? `<div class="personal-project-choices" role="group" aria-label="Direction for ${def.name}">${def.directions.map((choice) => `<button data-personal="${bind(() => act({ type: 'direction', id, choice }))}" aria-pressed="${p.direction === choice}">${esc(choice)}</button>`).join('')}</div><p class="personal-meta">${p.sessions} / 2 sessions in this chapter · ${p.total} sessions altogether</p>${button(d.actions.includes(`project-${id}`) ? 'A good session tonight' : 'Give it 40 minutes', () => act({ type: 'practice', id }), !p.direction ? 'Choose a direction first.' : d.actions.includes(`project-${id}`) ? 'Let the next idea come tomorrow.' : life.reason(40), true)}` : `<div class="personal-finished"><p>${def.outcomes[p.direction === def.directions[1] ? 1 : 0]}</p>${p.sharedWith ? `<strong>Shared with ${p.sharedWith === 'neighbours' ? 'your neighbours' : NPC_LIVES[p.sharedWith as keyof typeof NPC_LIVES].name} · Day ${p.completed}</strong>` : `${button(`Share with ${NPC_LIVES[def.person].name}`, () => act({ type: 'share', id, person: def.person }), life.reason(30), true)}${button('Share with the neighbourhood', () => act({ type: 'share', id, person: 'neighbours' }), life.reason(30))}<small>30 min · A response arrives the following day.</small>`}</div>`}` : button('Start this small project', () => act({ type: 'start', id }), '', true)}</article>`;
      })
      .join('')}</div>`;
  }
  function people() {
    const d = life.data;
    return `<div class="personal-opening"><span class="eyebrow">LIVES BESIDE YOURS</span><h3>They keep living, too.</h3><p>People move through their own turning points over several days. You can be present without having to solve their lives.</p></div><section class="personal-section"><h3>Your phone</h3><div class="personal-messages">${[
      ...d.messages,
    ]
      .reverse()
      .slice(0, 8)
      .map(
        (m) =>
          `<article><div class="personal-meta">${esc(m.from)} · DAY ${m.day}</div><h4>${esc(m.title)}</h4><p>${esc(m.body)}</p>${m.answered ? `<span class="personal-answer">${m.answered === 'now' ? 'You made time to talk.' : m.answered === 'tomorrow' ? 'You sent a voice note. A reply follows tomorrow.' : 'You asked for a quiet evening. They understood.'}</span>` : `<div class="personal-message-actions">${button('Talk now · 20 min', () => act({ type: 'message', id: m.id, choice: 'now' }), life.reason(20))}${button('Send a voice note', () => act({ type: 'message', id: m.id, choice: 'tomorrow' }))}${button('Ask for a quiet evening', () => act({ type: 'message', id: m.id, choice: 'boundary' }))}</div>`}</article>`,
      )
      .join('')}</div></section><div class="personal-cast">${PEOPLE.map((id) => {
      const p = d.people[id],
        def = NPC_LIVES[id],
        chapter = def.chapters[Math.min(2, p.chapter)];
      return `<article><div class="personal-person-head"><span>${def.name[0]}</span><div><h3>${def.name}</h3><small>${p.chapter === 3 ? 'A life still unfolding' : `Turning point ${p.chapter + 1} of 3`} · ${p.support} times you were there</small></div></div><h4>${p.chapter === 3 ? 'Still their own person' : chapter.title}</h4><p>${p.chapter === 3 ? `${def.name} has reached these three turning points. Their friendships and evening plans continue.` : chapter.setup}</p>${p.chapter < 3 ? `${button('Make space for this conversation', () => act({ type: 'support', person: id }), d.actions.includes(`support-${id}`) ? 'You were already there tonight.' : life.reason(30))}<small>30 min · Closeness +5 · They follow up tomorrow</small>` : button('Arrange an evening together', onEvening)}<details><summary>Your shared history</summary>${
        d.memories
          .filter(
            (m) => m.kind === 'person' && (m.title.includes(def.name) || m.body.includes(def.name)),
          )
          .slice(-5)
          .map((m) => `<p><strong>Day ${m.day} · ${esc(m.title)}</strong><br>${esc(m.body)}</p>`)
          .join('') || '<p>You are still getting to know each other.</p>'
      }</details></article>`;
    }).join(
      '',
    )}</div>${d.pending.length ? `<section class="personal-section"><h3>Threads that continue tomorrow</h3>${d.pending.map((p) => `<p>Day ${p.due} · ${esc(p.title)}</p>`).join('')}</section>` : ''}${button('Meet people in the neighbourhood', onEvening, '', true)}`;
  }
  function memories() {
    const d = life.data;
    return `<div class="personal-opening"><span class="eyebrow">THE LIFE YOU ARE ACTUALLY LIVING</span><h3>What stays.</h3><p>Your routines, finished projects, ordinary evenings and other people’s turning points belong to the same story.</p></div><div class="personal-timeline">${
      [...d.memories]
        .reverse()
        .map(
          (m) =>
            `<article class="${m.kind}"><span>DAY ${m.day}<small>${m.kind}</small></span><div><h4>${esc(m.title)}</h4><p>${esc(m.body)}</p></div></article>`,
        )
        .join('') || '<p>Your first moment is still ahead. You can begin with something small.</p>'
    }</div>`;
  }
  function draw() {
    if (disposed) return;
    life.sync();
    const scroll = host.scrollTop;
    handlers = new Map();
    index = 0;
    root.innerHTML = `<nav class="personal-tabs" aria-label="Your life">${(
      [
        ['today', 'Inner world'],
        ['pursuits', 'My own projects'],
        ['people', 'People & phone'],
        ['memories', 'Life journal'],
      ] as const
    )
      .map(
        ([id, name]) =>
          `<button data-tab="${id}" aria-pressed="${tab === id}">${name}${id === 'people' ? `<span>${life.data.messages.filter((m) => !m.answered).length}</span>` : ''}</button>`,
      )
      .join(
        '',
      )}</nav>${notice ? `<p class="personal-notice">${esc(notice)}</p>` : ''}${tab === 'today' ? today() : tab === 'pursuits' ? pursuits() : tab === 'people' ? people() : memories()}`;
    host.scrollTop = scroll;
  }
  function click(e: MouseEvent) {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b || b.disabled || !root.contains(b)) return;
    if (b.dataset.tab) {
      tab = b.dataset.tab as Tab;
      notice = '';
      liveRegion.clear();
      draw();
      root.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)?.focus();
      host.scrollTop = 0;
    } else handlers.get(b.dataset.personal || '')?.();
  }
  root.addEventListener('click', click);
  draw();
  return () => {
    disposed = true;
    liveRegion.destroy();
    root.removeEventListener('click', click);
    root.remove();
  };
}
