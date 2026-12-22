import type { StudioData } from './studio-contract';
import type { StudioStoryKind, StudioStoryMemory, StudioStoryView } from './studio-stories-contract';
import { getStudioStoryViews } from './studio-stories';

const esc = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
const initials = (name: string): string => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => Array.from(part)[0] ?? '').join('').toUpperCase();
const quotation = (value: string): string => /^[“"‘]/.test(value.trim()) ? esc(value) : `“${esc(value)}”`;
const places = { coffee: 'By the coffee machine', meeting: 'Around the table', desk: 'At the desk', entrance: 'At the door' };
const threads: { kind: StudioStoryKind; name: string; question: string; hint: string }[] = [
  { kind: 'credit', name: 'The work & the credit', question: 'Who gets to call it their work?', hint: 'Shared work gives people a stake in the result.' },
  { kind: 'offer', name: 'Reasons to stay', question: 'What makes this place worth staying for?', hint: 'As your team develops, the world outside takes notice.' },
  { kind: 'client', name: 'The client in the room', question: 'What is a good relationship worth?', hint: 'A delivery can be the beginning of a longer relationship.' },
  { kind: 'mentorship', name: 'What we pass on', question: 'Who gets the chance to grow?', hint: 'Experience matters when somebody else can learn from it.' },
];

function atTime(value: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  if (total > 0 && total % 480 === 0) return `day ${total / 480}, 17:00`;
  const minute = total % 480;
  return `day ${Math.floor(total / 480) + 1}, ${String(9 + Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function memoryList(memories: StudioStoryMemory[], compact = false): string {
  return `<ol class="sts-memories${compact ? ' is-compact' : ''}">${memories.map(memory => `<li class="is-${esc(memory.tone)}"><span class="sts-memory-day">Day ${esc(memory.day)}</span><div><strong>${esc(memory.title)}</strong><p>${esc(memory.text)}</p></div></li>`).join('')}</ol>`;
}

/** The parent owns modal state, pausing and focus containment. */
export function renderStudioStory(root: HTMLElement, view: StudioStoryView, onChoose: (choiceId: string) => void, onClose: () => void): () => void {
  root.classList.add('sts-dialog-content');
  const deadline = view.status === 'decision' && view.dueAt > 0 ? `<span class="sts-deadline">Before ${esc(atTime(view.dueAt))}</span>` : '';
  root.innerHTML = `<article class="sts-conversation" data-story-kind="${esc(view.kind)}">
    <header class="sts-conversation-heading"><div class="sts-scene-caption"><span class="sts-scene-dot" aria-hidden="true"></span>${esc(places[view.place])}</div><p class="sts-chapter">${esc(view.chapter)}</p><h2>${esc(view.title)}</h2><p class="sts-cause"><span>Because</span> ${esc(view.cause)}</p></header>
    <div class="sts-exchange" aria-label="Conversation">${view.lines.map((line, index) => `<div class="sts-line" style="--sts-line:${index}"><span class="sts-initial" aria-hidden="true">${esc(initials(line.speaker))}</span><blockquote><cite>${esc(line.speaker)}</cite><p>${quotation(line.text)}</p></blockquote></div>`).join('')}</div>
    ${view.choices.length ? `<section class="sts-decision" aria-label="Your response"><div class="sts-decision-heading"><h3>What do you say?</h3>${deadline}</div><div class="sts-choices">${view.choices.map((choice, index) => `<button class="sts-choice" type="button" data-story-choice="${esc(choice.id)}"${choice.disabledReason ? ' disabled' : ''}><span class="sts-choice-number" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><span class="sts-choice-copy"><strong>${esc(choice.label)}</strong><span>${esc(choice.detail)}</span>${choice.disabledReason ? `<em>${esc(choice.disabledReason)}</em>` : ''}</span></button>`).join('')}</div></section>` : `<p class="sts-aftermath">${esc(view.summary)}</p>`}
    ${view.memories.length ? `<details class="sts-history"><summary>How we got here <span>${view.memories.length} ${view.memories.length === 1 ? 'memory' : 'memories'}</span></summary>${memoryList(view.memories, true)}</details>` : ''}
    <footer class="sts-conversation-foot"><span>${view.status === 'decision' ? 'The clock is paused. The choice is yours.' : view.status === 'resolved' ? 'This is part of your studio’s history now.' : 'The next chapter is still unfolding.'}</span><button type="button" data-story-close>${view.status === 'decision' ? 'Leave for now' : 'Back to the floor'}</button></footer>
  </article>`;
  const click = (event: Event): void => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>('button');
    if (!button || !root.contains(button) || button.disabled) return;
    if (button.hasAttribute('data-story-close')) onClose();
    else if (button.dataset.storyChoice) onChoose(button.dataset.storyChoice);
  };
  root.addEventListener('click', click);
  return () => { root.removeEventListener('click', click); root.classList.remove('sts-dialog-content'); };
}

function cultureCopy(state: StudioData): { title: string; description: string; notes: { name: string; text: string; value: number }[] } {
  const culture = state.stories?.culture;
  if (!culture) return { title: 'A place still becoming itself.', description: 'The kind of studio you build will show in the choices people remember.', notes: [] };
  const values = [{ key: 'care', value: culture.care }, { key: 'craft', value: culture.craft }, { key: 'voice', value: culture.voice }].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const strongest = values[0];
  const title = !strongest.value ? 'A place still becoming itself.'
    : strongest.key === 'care' ? strongest.value > 0 ? 'A place that looks after its people.' : 'A place that asks people to endure.'
    : strongest.key === 'craft' ? strongest.value > 0 ? 'A place that stands behind its work.' : 'A place that puts delivery first.'
    : strongest.value > 0 ? 'A place where people have a say.' : 'A place with one voice at the top.';
  const memories = state.stories?.arcs.reduce((total, story) => total + story.memories.length, 0) ?? 0;
  return {
    title,
    description: memories ? 'Not a policy on the wall. A pattern in the choices you have made.' : 'The kind of studio you build will show in the choices people remember.',
    notes: [
      { name: 'Care', value: culture.care, text: culture.care > 0 ? 'You have made room for people’s needs.' : culture.care < 0 ? 'Immediate demands have come before people’s needs.' : 'How you look after people is still taking shape.' },
      { name: 'Craft', value: culture.craft, text: culture.craft > 0 ? 'You have protected what the work can honestly promise.' : culture.craft < 0 ? 'Getting the work out has come before protecting its standard.' : 'What you are willing to stand behind is still taking shape.' },
      { name: 'Voice', value: culture.voice, text: culture.voice > 0 ? 'You have made people’s authorship visible.' : culture.voice < 0 ? 'The studio’s name has come before individual credit.' : 'Who gets heard and credited is still taking shape.' },
    ],
  };
}

function keepsakeArt(person: 'maya' | 'theo' | 'jules' | 'leon'): string {
  if (person === 'maya') {
    return `<svg viewBox="0 0 64 56" fill="none" aria-hidden="true"><rect x="8" y="6" width="48" height="44" rx="2" fill="#f7eed8" stroke="#80654a" stroke-width="2.5"/><rect x="18" y="21" width="11" height="11" rx="1.5" fill="#709188"/><path d="M29 24h2.5a2 2 0 0 1 0 4H29" stroke="#536b61" stroke-width="1.8"/><rect x="35" y="21" width="11" height="11" rx="1.5" fill="#709188"/><path d="M46 24h2.5a2 2 0 0 1 0 4H46" stroke="#536b61" stroke-width="1.8"/><line x1="16" y1="38" x2="48" y2="38" stroke="#ba8c6d" stroke-width="2"/></svg>`;
  }
  if (person === 'theo') {
    return `<svg viewBox="0 0 64 56" fill="none" aria-hidden="true"><g transform="rotate(6 32 30)"><path d="M13 24c0 14 7.5 20 19 20s19-6 19-20H13z" fill="#7498a8" stroke="#476674" stroke-width="1.8"/><ellipse cx="32" cy="24" rx="19" ry="5.5" fill="#9bc0ce" stroke="#476674" stroke-width="1.8"/><path d="M21 43h22" stroke="#3c5662" stroke-width="2.4" stroke-linecap="round"/></g></svg>`;
  }
  if (person === 'jules') {
    return `<svg viewBox="0 0 64 56" fill="none" aria-hidden="true"><line x1="47" y1="20" x2="54" y2="5" stroke="#7d8f8b" stroke-width="2" stroke-linecap="round"/><rect x="10" y="18" width="44" height="28" rx="3" fill="#aa7951" stroke="#6f4c30" stroke-width="1.8"/><rect x="16" y="24" width="21" height="16" rx="1.5" fill="#4f483e"/><line x1="19" y1="28" x2="34" y2="28" stroke="#c39c78" stroke-width="1.4"/><line x1="19" y1="32" x2="34" y2="32" stroke="#c39c78" stroke-width="1.4"/><line x1="19" y1="36" x2="34" y2="36" stroke="#c39c78" stroke-width="1.4"/><circle cx="45" cy="30" r="4.5" fill="#e8c373" stroke="#8f6c2e" stroke-width="1.4"/><rect x="42" y="38" width="6" height="2.5" rx="1" fill="#dbc084"/></svg>`;
  }
  return `<svg viewBox="0 0 64 56" fill="none" aria-hidden="true"><rect x="9" y="16" width="46" height="30" rx="2.5" fill="#56655e" stroke="#333e38" stroke-width="1.8"/><rect x="14" y="21" width="36" height="15" rx="1.5" fill="#e0bd77"/><circle cx="23" cy="28.5" r="4.5" fill="#635446"/><circle cx="23" cy="28.5" r="1.8" fill="#f7eed8"/><circle cx="41" cy="28.5" r="4.5" fill="#635446"/><circle cx="41" cy="28.5" r="1.8" fill="#f7eed8"/><rect x="21" y="39" width="22" height="3.5" rx="1" fill="#d9cba6"/></svg>`;
}

function renderMeridianSection(state: StudioData): string {
  const legacy = state.legacy;
  if (!legacy) {
    return `<section class="sts-meridian is-empty" id="sts-meridian" aria-label="Carried from Meridian">
      <div class="sts-meridian-head">
        <div>
          <span class="sts-eyebrow">FROM MERIDIAN OFFICE</span>
          <h3>Your earlier chapter</h3>
          <p>No Meridian keepsakes have been brought over yet. Whenever you play Office Hours at Meridian, your keepsakes and remembered moments can sit on the studio shelf.</p>
        </div>
        <button type="button" class="sts-sync-btn" data-sync-legacy>Check Meridian save</button>
      </div>
    </section>`;
  }
  const keepsakeCards = legacy.keepsakes.length
    ? `<div class="sts-keepsake-grid">${legacy.keepsakes.map(k => `<article class="sts-keepsake-card">
        <div class="sts-keepsake-art">${keepsakeArt(k.person)}</div>
        <div class="sts-keepsake-copy">
          <div class="sts-keepsake-meta"><span>${esc(k.name)}</span><span>Day ${esc(k.day)}</span></div>
          <h4>${esc(k.item)}</h4>
          <p>${esc(k.stillLife)}</p>
          ${k.used ? `<p class="sts-keepsake-home">${esc(k.fromHome)}</p>` : ''}
        </div>
      </article>`).join('')}</div>`
    : `<p class="sts-meridian-note">No keepsakes on your Meridian windowsill yet. Share a quiet coffee moment there and sync again to place them on the shelf.</p>`;

  const memoryItems = legacy.memories.slice(0, 5);
  const memoriesMarkup = memoryItems.length
    ? `<ol class="sts-memories sts-meridian-memories">${memoryItems.map(m => `<li class="is-info"><span class="sts-memory-day">Day ${esc(m.day)}</span><div><strong>${esc(m.title)}</strong>${m.body ? `<p>${esc(m.body)}</p>` : ''}</div></li>`).join('')}</ol>`
    : '';

  const deliveredLine = legacy.deliveredTitles.length
    ? `<p class="sts-meridian-foot">Delivered at Meridian: ${legacy.deliveredTitles.slice(-3).map(t => esc(t)).join(' · ')}.</p>`
    : '';

  return `<section class="sts-meridian" id="sts-meridian" aria-label="Carried from Meridian">
    <div class="sts-meridian-head">
      <div>
        <span class="sts-eyebrow">CARRIED FROM MERIDIAN</span>
        <h3>${esc(legacy.playerName)}’s earlier chapter</h3>
        <p>Day ${esc(legacy.day)} · ${esc(legacy.roleTitle)}${legacy.valueLabel ? ` · Guided by ${esc(legacy.valueLabel)}` : ''} · ${legacy.keepsakes.length} ${legacy.keepsakes.length === 1 ? 'keepsake' : 'keepsakes'} on the shelf</p>
      </div>
      <button type="button" class="sts-sync-btn" data-sync-legacy>Refresh from Meridian</button>
    </div>
    ${keepsakeCards}
    ${memoriesMarkup}
    ${deliveredLine}
  </section>`;
}

/** A saved-history view; opening it never advances or invents a story. */
export function renderStudioChronicle(
  root: HTMLElement,
  state: StudioData,
  onFocus: (storyId: string) => void,
  onSyncLegacy?: () => void,
  focusSection?: 'meridian',
): () => void {
  const views = getStudioStoryViews(state);
  const culture = cultureCopy(state);
  root.classList.add('sts-chronicle-root');
  const ordered = [...views].sort((a, b) => {
    const priority = { decision: 0, waiting: 1, resolved: 2 };
    const dayA = a.memories.at(-1)?.day ?? state.stories?.arcs.find(story => story.id === a.id)?.startedDay ?? 0;
    const dayB = b.memories.at(-1)?.day ?? state.stories?.arcs.find(story => story.id === b.id)?.startedDay ?? 0;
    return priority[a.status] - priority[b.status] || dayB - dayA;
  });
  root.innerHTML = `<div class="sts-chronicle">
    <section class="sts-culture" aria-label="Your studio culture"><span class="sts-eyebrow">THE STUDIO REMEMBERS</span><h2>${esc(culture.title)}</h2><p>${esc(culture.description)}</p>${culture.notes.length ? `<dl>${culture.notes.map(note => `<div><dt>${esc(note.name)} <span>${note.value > 0 ? '+' : ''}${esc(note.value)}</span></dt><dd>${esc(note.text)}</dd></div>`).join('')}</dl><p class="sts-culture-note">These signed values record earlier choices. Some conversations refer back to them.</p>` : ''}</section>
    ${renderMeridianSection(state)}
    <nav class="sts-thread-index" aria-label="Story threads"><button type="button" data-story-filter="all" class="is-selected" aria-pressed="true">All threads <span>${views.length}</span></button>${threads.map(thread => `<button type="button" data-story-filter="${thread.kind}" aria-pressed="false">${esc(thread.name)} <span>${views.filter(view => view.kind === thread.kind).length}</span></button>`).join('')}</nav>
    <div class="sts-thread-intro" hidden></div>
    <div class="sts-story-stream">${ordered.map(view => `<article class="sts-journal-story is-${view.status}" data-story-thread="${esc(view.kind)}"><div class="sts-journal-meta"><span>${esc(view.chapter)}</span><span class="sts-story-state">${view.status === 'decision' ? 'Your move' : view.status === 'waiting' ? 'Unfolding' : 'Remembered'}</span></div><h3>${esc(view.title)}</h3><p class="sts-journal-cause">${esc(view.cause)}</p>${view.memories.length ? memoryList(view.memories) : ''}<div class="sts-journal-next"><p>${esc(view.summary)}</p><button type="button" data-story-focus="${esc(view.id)}">${view.status === 'decision' ? 'Join the conversation' : view.status === 'waiting' ? 'Visit this thread' : 'Read the scene'}</button></div></article>`).join('')}</div>
    <div class="sts-chronicle-empty"${views.length ? ' hidden' : ''}><span class="sts-empty-mark" aria-hidden="true">&</span><h3>No one has a story here yet.</h3><p>Bring people into the studio. Work together, develop their skills and deliver to clients. The conversations that grow out of that will be kept here.</p><p class="sts-empty-detail">Credit. Loyalty. Trust. A chance to grow.<br>Four threads, shaped by what actually happens.</p></div>
    <p class="sts-journal-note">A remembered choice is part of the next conversation.</p>
  </div>`;

  if (focusSection === 'meridian') {
    requestAnimationFrame(() => root.querySelector('#sts-meridian')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  const click = (event: Event): void => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>('button');
    if (!button || !root.contains(button) || button.disabled) return;
    if (button.hasAttribute('data-sync-legacy')) { onSyncLegacy?.(); return; }
    if (button.dataset.storyFocus) { onFocus(button.dataset.storyFocus); return; }
    const filter = button.dataset.storyFilter;
    if (!filter) return;
    root.querySelectorAll<HTMLButtonElement>('[data-story-filter]').forEach(tab => {
      const selected = tab.dataset.storyFilter === filter;
      tab.classList.toggle('is-selected', selected);
      tab.setAttribute('aria-pressed', String(selected));
    });
    root.querySelectorAll<HTMLElement>('[data-story-thread]').forEach(article => { article.hidden = filter !== 'all' && article.dataset.storyThread !== filter; });
    const thread = threads.find(item => item.kind === filter);
    const intro = root.querySelector<HTMLElement>('.sts-thread-intro')!;
    intro.hidden = !thread;
    if (thread) intro.innerHTML = `<h3>${esc(thread.question)}</h3><p>${esc(thread.hint)}</p>`;
    const count = filter === 'all' ? views.length : views.filter(view => view.kind === filter).length;
    const empty = root.querySelector<HTMLElement>('.sts-chronicle-empty')!;
    empty.hidden = count > 0;
    empty.querySelector('h3')!.textContent = filter === 'all' ? 'No one has a story here yet.' : 'This thread has not begun.';
  };
  root.addEventListener('click', click);
  return () => { root.removeEventListener('click', click); root.classList.remove('sts-chronicle-root'); };
}
