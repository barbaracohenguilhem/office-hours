import type { StudioData } from './studio-contract';
import { getStudioStoryViews } from './studio-stories';
import type {
  StudioStoryKind,
  StudioStoryMemory,
  StudioStoryView,
} from './studio-stories-contract';

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!,
  );
const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? '')
    .join('')
    .toUpperCase();
const quotation = (value: string): string =>
  /^[“"‘]/.test(value.trim()) ? esc(value) : `“${esc(value)}”`;
const places = {
  coffee: 'By the coffee machine',
  meeting: 'Around the table',
  desk: 'At the desk',
  entrance: 'At the door',
};
const threads: { kind: StudioStoryKind; name: string; question: string; hint: string }[] = [
  {
    kind: 'credit',
    name: 'The work & the credit',
    question: 'Who gets to call it their work?',
    hint: 'Shared work gives people a stake in the result.',
  },
  {
    kind: 'offer',
    name: 'Reasons to stay',
    question: 'What makes this place worth staying for?',
    hint: 'As your team develops, the world outside takes notice.',
  },
  {
    kind: 'client',
    name: 'The client in the room',
    question: 'What is a good relationship worth?',
    hint: 'A delivery can be the beginning of a longer relationship.',
  },
  {
    kind: 'mentorship',
    name: 'What we pass on',
    question: 'Who gets the chance to grow?',
    hint: 'Experience matters when somebody else can learn from it.',
  },
];

function atTime(value: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  if (total > 0 && total % 480 === 0) return `day ${total / 480}, 17:00`;
  const minute = total % 480;
  return `day ${Math.floor(total / 480) + 1}, ${String(9 + Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function memoryList(memories: StudioStoryMemory[], compact = false): string {
  return `<ol class="sts-memories${compact ? ' is-compact' : ''}">${memories.map((memory) => `<li class="is-${esc(memory.tone)}"><span class="sts-memory-day">Day ${esc(memory.day)}</span><div><strong>${esc(memory.title)}</strong><p>${esc(memory.text)}</p></div></li>`).join('')}</ol>`;
}

/** The parent owns modal state, pausing and focus containment. */
export function renderStudioStory(
  root: HTMLElement,
  view: StudioStoryView,
  onChoose: (choiceId: string) => void,
  onClose: () => void,
): () => void {
  root.classList.add('sts-dialog-content');
  const deadline =
    view.status === 'decision' && view.dueAt > 0
      ? `<span class="sts-deadline">Before ${esc(atTime(view.dueAt))}</span>`
      : '';
  root.innerHTML = `<article class="sts-conversation" data-story-kind="${esc(view.kind)}">
    <header class="sts-conversation-heading"><div class="sts-scene-caption"><span class="sts-scene-dot" aria-hidden="true"></span>${esc(places[view.place])}</div><p class="sts-chapter">${esc(view.chapter)}</p><h2>${esc(view.title)}</h2><p class="sts-cause"><span>Because</span> ${esc(view.cause)}</p></header>
    <div class="sts-exchange" role="region" aria-label="Conversation">${view.lines.map((line, index) => `<div class="sts-line" style="--sts-line:${index}"><span class="sts-initial" aria-hidden="true">${esc(initials(line.speaker))}</span><blockquote><cite>${esc(line.speaker)}</cite><p>${quotation(line.text)}</p></blockquote></div>`).join('')}</div>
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
  return () => {
    root.removeEventListener('click', click);
    root.classList.remove('sts-dialog-content');
  };
}

function cultureCopy(state: StudioData): {
  title: string;
  description: string;
  notes: { name: string; text: string; value: number }[];
} {
  const culture = state.stories?.culture;
  if (!culture)
    return {
      title: 'A place still becoming itself.',
      description: 'The kind of studio you build will show in the choices people remember.',
      notes: [],
    };
  const values = [
    { key: 'care', value: culture.care },
    { key: 'craft', value: culture.craft },
    { key: 'voice', value: culture.voice },
  ].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const strongest = values[0];
  const title = !strongest.value
    ? 'A place still becoming itself.'
    : strongest.key === 'care'
      ? strongest.value > 0
        ? 'A place that looks after its people.'
        : 'A place that asks people to endure.'
      : strongest.key === 'craft'
        ? strongest.value > 0
          ? 'A place that stands behind its work.'
          : 'A place that puts delivery first.'
        : strongest.value > 0
          ? 'A place where people have a say.'
          : 'A place with one voice at the top.';
  const memories =
    state.stories?.arcs.reduce((total, story) => total + story.memories.length, 0) ?? 0;
  return {
    title,
    description: memories
      ? 'Not a policy on the wall. A pattern in the choices you have made.'
      : 'The kind of studio you build will show in the choices people remember.',
    notes: [
      {
        name: 'Care',
        value: culture.care,
        text:
          culture.care > 0
            ? 'You have made room for people’s needs.'
            : culture.care < 0
              ? 'Immediate demands have come before people’s needs.'
              : 'How you look after people is still taking shape.',
      },
      {
        name: 'Craft',
        value: culture.craft,
        text:
          culture.craft > 0
            ? 'You have protected what the work can honestly promise.'
            : culture.craft < 0
              ? 'Getting the work out has come before protecting its standard.'
              : 'What you are willing to stand behind is still taking shape.',
      },
      {
        name: 'Voice',
        value: culture.voice,
        text:
          culture.voice > 0
            ? 'You have made people’s authorship visible.'
            : culture.voice < 0
              ? 'The studio’s name has come before individual credit.'
              : 'Who gets heard and credited is still taking shape.',
      },
    ],
  };
}

/** A saved-history view; opening it never advances or invents a story. */
export function renderStudioChronicle(
  root: HTMLElement,
  state: StudioData,
  onFocus: (storyId: string) => void,
): () => void {
  const views = getStudioStoryViews(state);
  const culture = cultureCopy(state);
  root.classList.add('sts-chronicle-root');
  const ordered = [...views].sort((a, b) => {
    const priority = { decision: 0, waiting: 1, resolved: 2 };
    const dayA =
      a.memories.at(-1)?.day ??
      state.stories?.arcs.find((story) => story.id === a.id)?.startedDay ??
      0;
    const dayB =
      b.memories.at(-1)?.day ??
      state.stories?.arcs.find((story) => story.id === b.id)?.startedDay ??
      0;
    return priority[a.status] - priority[b.status] || dayB - dayA;
  });
  root.innerHTML = `<div class="sts-chronicle">
    <section class="sts-culture" aria-label="Your studio culture"><span class="sts-eyebrow">THE STUDIO REMEMBERS</span><h2>${esc(culture.title)}</h2><p>${esc(culture.description)}</p>${culture.notes.length ? `<dl>${culture.notes.map((note) => `<div><dt>${esc(note.name)} <span>${note.value > 0 ? '+' : ''}${esc(note.value)}</span></dt><dd>${esc(note.text)}</dd></div>`).join('')}</dl><p class="sts-culture-note">These signed values record earlier choices. Some conversations refer back to them.</p>` : ''}</section>
    <nav class="sts-thread-index" aria-label="Story threads"><button type="button" data-story-filter="all" class="is-selected" aria-pressed="true">All threads <span>${views.length}</span></button>${threads.map((thread) => `<button type="button" data-story-filter="${thread.kind}" aria-pressed="false">${esc(thread.name)} <span>${views.filter((view) => view.kind === thread.kind).length}</span></button>`).join('')}</nav>
    <div class="sts-thread-intro" hidden></div>
    <div class="sts-story-stream">${ordered.map((view) => `<article class="sts-journal-story is-${view.status}" data-story-thread="${esc(view.kind)}"><div class="sts-journal-meta"><span>${esc(view.chapter)}</span><span class="sts-story-state">${view.status === 'decision' ? 'Your move' : view.status === 'waiting' ? 'Unfolding' : 'Remembered'}</span></div><h3>${esc(view.title)}</h3><p class="sts-journal-cause">${esc(view.cause)}</p>${view.memories.length ? memoryList(view.memories) : ''}<div class="sts-journal-next"><p>${esc(view.summary)}</p><button type="button" data-story-focus="${esc(view.id)}">${view.status === 'decision' ? 'Join the conversation' : view.status === 'waiting' ? 'Visit this thread' : 'Read the scene'}</button></div></article>`).join('')}</div>
    <div class="sts-chronicle-empty"${views.length ? ' hidden' : ''}><span class="sts-empty-mark" aria-hidden="true">&</span><h3>No one has a story here yet.</h3><p>Bring people into the studio. Work together, develop their skills and deliver to clients. The conversations that grow out of that will be kept here.</p><p class="sts-empty-detail">Credit. Loyalty. Trust. A chance to grow.<br>Four threads, shaped by what actually happens.</p></div>
    <p class="sts-journal-note">A remembered choice is part of the next conversation.</p>
  </div>`;

  const click = (event: Event): void => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>('button');
    if (!button || !root.contains(button) || button.disabled) return;
    if (button.dataset.storyFocus) {
      onFocus(button.dataset.storyFocus);
      return;
    }
    const filter = button.dataset.storyFilter;
    if (!filter) return;
    root.querySelectorAll<HTMLButtonElement>('[data-story-filter]').forEach((tab) => {
      const selected = tab.dataset.storyFilter === filter;
      tab.classList.toggle('is-selected', selected);
      tab.setAttribute('aria-pressed', String(selected));
    });
    root.querySelectorAll<HTMLElement>('[data-story-thread]').forEach((article) => {
      article.hidden = filter !== 'all' && article.dataset.storyThread !== filter;
    });
    const thread = threads.find((item) => item.kind === filter);
    const intro = root.querySelector<HTMLElement>('.sts-thread-intro')!;
    intro.hidden = !thread;
    if (thread) intro.innerHTML = `<h3>${esc(thread.question)}</h3><p>${esc(thread.hint)}</p>`;
    const count =
      filter === 'all' ? views.length : views.filter((view) => view.kind === filter).length;
    const empty = root.querySelector<HTMLElement>('.sts-chronicle-empty')!;
    empty.hidden = count > 0;
    empty.querySelector('h3')!.textContent =
      filter === 'all' ? 'No one has a story here yet.' : 'This thread has not begun.';
  };
  root.addEventListener('click', click);
  return () => {
    root.removeEventListener('click', click);
    root.classList.remove('sts-chronicle-root');
  };
}
