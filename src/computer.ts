import type {
  CoworkerView,
  Department,
  OfficeAction,
  OfficeBridge,
  OfficeChoice,
  OfficeSnapshot,
} from './office-contract';
import type { ActionResult } from './simulation';
import './computer.css';

export type ComputerApp = 'mail' | 'chat' | 'calendar' | 'work' | 'team' | 'journal' | 'sheets';
type WorkKind = 'inbox' | 'report' | 'printer' | 'meeting' | 'archive';
export interface ComputerOptions {
  onResult: (result: ActionResult) => void;
  onClose: () => void;
  onWork: (kind: WorkKind) => void;
  onTravel: (department: Department) => void;
  initialApp?: ComputerApp;
  onPolitics?: () => void;
  onProjects?: () => void;
}
type SheetRow = { id: string; title: string; units: number; minutes: number };
const APPS: { id: ComputerApp; label: string; glyph: string }[] = [
  { id: 'mail', label: 'Mail', glyph: 'mail' },
  { id: 'chat', label: 'Team chat', glyph: 'chat' },
  { id: 'calendar', label: 'Calendar', glyph: 'calendar' },
  { id: 'work', label: 'Work', glyph: 'work' },
  { id: 'sheets', label: 'Sheets', glyph: 'sheets' },
  { id: 'team', label: 'Team', glyph: 'team' },
  { id: 'journal', label: 'Journal', glyph: 'journal' },
];
const GLYPHS: Record<string, string> = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
  chat: '<path d="M4 4h16v12H9l-5 4V4Z"/><path d="M8 8h8M8 12h5"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 10h18M7 14h3M14 14h3M7 17h3"/>',
  work: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12h18M10 12v3h4v-3"/>',
  sheets:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 6"/>',
  journal: '<path d="M5 3h14v18H5zM5 7H3M5 12H3M5 17H3M9 7h6M9 11h6M9 15h4"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  back: '<path d="m14 6-6 6 6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3"/>',
  place:
    '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
};
const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const icon = (name: string): string =>
  `<svg class="mos-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[name] || GLYPHS.work}</svg>`;
const percent = (n: number): number =>
  Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 0)));
const currency = (n: number): string =>
  `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const titleCase = (value: string): string =>
  value.replace(/(^|[ _-])\w/g, (s) => s.toUpperCase()).replace(/[_-]/g, ' ');
const minutesAt = (stamp: string): number => {
  const m = stamp.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return Number.NaN;
  let hours = Number(m[1]);
  if (m[3]) {
    hours %= 12;
    if (m[3].toUpperCase() === 'PM') hours += 12;
  }
  return hours * 60 + Number(m[2]);
};
const isWorkKind = (action: string): action is WorkKind =>
  ['inbox', 'report', 'printer', 'meeting', 'archive'].includes(action);
const avatar = (person: Pick<CoworkerView, 'name' | 'color'>): string =>
  `<span class="mos-avatar" style="--mos-avatar:${/^#[\da-f]{3,8}$/i.test(person.color) ? person.color : '#758774'}">${esc(person.name.slice(0, 1))}</span>`;
const disabled = (condition: boolean): string => (condition ? ' disabled' : '');

/** Mount one self-contained, fictional workstation. The caller owns the outer modal. */
export function mountComputer(
  container: HTMLElement,
  bridge: OfficeBridge,
  options: ComputerOptions,
): () => void {
  let disposed = false;
  let active: ComputerApp = options.initialApp || 'mail';
  let renderedApp: ComputerApp | null = null;
  let snapshot = bridge.getSnapshot();
  let selectedMail = '';
  let selectedChannel = 'general';
  let showDetail = false;
  let selectedTask = '';
  let selectedNpc = snapshot.coworkers[0]?.id || '';
  let localNotice = '';
  let localNoticeTone = 'good';
  let onlyUnread = false;
  let sheetSaved = true;
  const sheetKey = `office-hours-meridian-sheet-v2:${snapshot.playerName.toLowerCase().trim()}`;
  let sheetDay = snapshot.day;
  let sheetRows: SheetRow[] = [];
  const sheetDefaults = (): SheetRow[] =>
    snapshot.tasks
      .filter((t) => !t.done && !t.delegated)
      .map((t) => ({
        id: t.id,
        title: t.title,
        units: 1,
        minutes:
          (
            { inbox: 30, report: 45, printer: 20, meeting: 40, archive: 25 } as Record<
              string,
              number
            >
          )[t.action] || 30,
      }));
  try {
    const stored = JSON.parse(localStorage.getItem(sheetKey) || 'null');
    if (stored?.day === snapshot.day && Array.isArray(stored.rows))
      sheetRows = stored.rows
        .filter(
          (r: SheetRow) =>
            r &&
            typeof r.id === 'string' &&
            typeof r.title === 'string' &&
            Number.isFinite(r.units) &&
            Number.isFinite(r.minutes),
        )
        .map((r: SheetRow) => ({
          id: r.id,
          title: r.title,
          units: Math.max(0, Math.min(20, r.units)),
          minutes: Math.max(0, Math.min(480, r.minutes)),
        }));
  } catch {
    /* A private browser can still use the sheet for this session. */
  }
  if (!sheetRows.length) sheetRows = sheetDefaults();
  container.classList.add('mos-host');
  const shell = document.createElement('section');
  shell.className = 'mos';
  shell.setAttribute('aria-label', 'Meridian OS workstation');
  container.replaceChildren(shell);

  function perform(action: OfficeAction): void {
    if (disposed) return;
    const r = bridge.act(action);
    if (disposed) return;
    localNotice = r.message || r.title;
    localNoticeTone = r.ok ? 'good' : 'bad';
    options.onResult(r);
    if (!disposed) {
      render();
      if (action.type === 'chat') {
        const feed = shell.querySelector('.mos-chat-feed');
        if (feed) feed.scrollTop = feed.scrollHeight;
      }
    }
  }
  function saveSheet(): void {
    try {
      localStorage.setItem(sheetKey, JSON.stringify({ day: sheetDay, rows: sheetRows }));
      sheetSaved = true;
    } catch {
      sheetSaved = false;
    }
  }
  function choicesHTML(choices: OfficeChoice[], type: 'reply' | 'case', id: string): string {
    return `<div class="mos-choices">${choices.map((c, i) => `<button class="mos-choice" data-office-action="${type}" data-id="${esc(id)}" data-choice="${esc(c.id)}"${disabled(!!c.disabled)}><span class="mos-choice-index">${String(i + 1).padStart(2, '0')}</span><span><strong>${esc(c.label)}</strong><small>${esc(c.detail)}</small>${c.disabled && c.reason ? `<em>${esc(c.reason)}</em>` : ''}</span>${icon('arrow')}</button>`).join('')}</div>`;
  }
  function empty(title: string, body: string, glyph = 'check'): string {
    return `<div class="mos-empty">${icon(glyph)}<h3>${esc(title)}</h3><p>${esc(body)}</p></div>`;
  }
  function sectionHead(kicker: string, title: string, body = ''): string {
    return `<div class="mos-section-head"><span class="mos-kicker">${esc(kicker)}</span><h2>${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}</div>`;
  }
  function mailHTML(): string {
    const messages = onlyUnread ? snapshot.messages.filter((m) => !m.read) : snapshot.messages;
    const selected = snapshot.messages.find((m) => m.id === selectedMail);
    return `<div class="mos-split ${showDetail ? 'mos-show-detail' : ''}"><aside class="mos-list-pane"><div class="mos-list-heading"><div><span class="mos-kicker">CORRESPONDENCE</span><h2>Inbox<span>${snapshot.messages.length}</span></h2></div><button class="mos-filter ${onlyUnread ? 'is-active' : ''}" data-ui="unread" aria-pressed="${onlyUnread}">${onlyUnread ? 'Show all' : 'Unread'}</button></div><div class="mos-message-list">${messages.length ? messages.map((m) => `<button class="mos-message ${m.id === selectedMail ? 'is-selected' : ''} ${!m.read ? 'is-unread' : ''}" data-mail="${esc(m.id)}" aria-pressed="${m.id === selectedMail}"><span class="mos-message-meta"><strong>${esc(m.sender)}</strong><time>${esc(m.time)}</time></span><span class="mos-message-subject">${esc(m.subject)}</span><span class="mos-message-preview">${esc(m.body)}</span><span class="mos-tag ${m.resolved ? 'mos-tag-done' : ''}">${esc(mailStatus(m))}</span></button>`).join('') : empty('All caught up.', 'No unread messages. Switch to all mail to revisit a conversation.', 'mail')}</div></aside><article class="mos-detail-pane"><button class="mos-back" data-ui="back">${icon('back')} Back to inbox</button>${
      selected
        ? `<div class="mos-letter-heading"><span class="mos-kicker">${esc(selected.tag || 'MERIDIAN INTERNAL')}</span><h2 tabindex="-1">${esc(selected.subject)}</h2><div class="mos-letter-address"><span><strong>${esc(selected.sender)}</strong><small>To ${esc(snapshot.playerName)} · ${esc(selected.time)}</small></span>${selected.resolved ? `<span class="mos-tag mos-tag-done">${icon('check')} ${esc(mailStatus(selected))}</span>` : ''}</div></div><div class="mos-letter-body">${esc(
            selected.body,
          )
            .split('\n')
            .map((p) => (p ? `<p>${p}</p>` : '<br>'))
            .join(
              '',
            )}</div>${selected.reply ? `<div class="mos-reply-record"><span class="mos-kicker">RECORDED OUTCOME</span><p>${esc(selected.reply)}</p></div>` : ''}${!selected.resolved && selected.choices.length ? `<div class="mos-subhead"><h3>How will you respond?</h3><p>Your reply becomes part of this office’s story.</p></div>${snapshot.cases.some((c) => c.id === selected.id) ? '<button class="mos-location-link" data-ui="open-case">Review situation & investigation locations ' + icon('arrow') + '</button>' : ''}${choicesHTML(selected.choices, 'reply', selected.id)}` : !selected.resolved ? `<div class="mos-inline-note">${icon('mail')} This message is for your information. No reply needed.</div>` : ''}`
        : empty(
            'Your correspondence, in one place.',
            'Select a message to read it and choose a reply.',
            'mail',
          )
    }</article></div>`;
  }
  function mailStatus(message: OfficeSnapshot['messages'][number]): string {
    if (!message.resolved) return message.tag || 'Inbox';
    if (message.tag.toLowerCase().includes('missed')) return 'Deadline missed';
    return message.reply ? 'Decision recorded' : 'Read only';
  }
  function publicChannels(): string[] {
    const names = new Set(['#studio', '#team', '#decisions', '#operations']);
    for (const chat of snapshot.chats)
      if (
        !snapshot.coworkers.some(
          (c) => c.id === chat.channel || c.name.toLowerCase() === chat.channel.toLowerCase(),
        )
      )
        names.add(chat.channel);
    return [...names];
  }
  function channelMessages(): typeof snapshot.chats {
    if (selectedChannel === 'general')
      return snapshot.chats.filter((c) => publicChannels().includes(c.channel));
    const npc = snapshot.coworkers.find((c) => c.id === selectedChannel);
    return snapshot.chats.filter(
      (c) =>
        c.channel === selectedChannel ||
        (!!npc && c.channel.toLowerCase() === npc.name.toLowerCase()),
    );
  }
  function checkedIn(npcId: string): boolean {
    return snapshot.journal.some(
      (e) => e.day === snapshot.day && e.id === `d${snapshot.day}-${npcId}-checkin`,
    );
  }
  function chatHTML(): string {
    const person = snapshot.coworkers.find((c) => c.id === selectedChannel);
    const chats = channelMessages();
    const isCheckedIn = person ? checkedIn(person.id) : false;
    const topics = [
      { id: 'help', title: 'Offer a hand', detail: '18 min · Ease their workload' },
      { id: 'credit', title: 'Give them credit', detail: '10 min · Recognize their work publicly' },
      { id: 'coffee', title: 'Invite for coffee', detail: '12 min · $3 · Take a proper break' },
      { id: 'boundary', title: 'Set a boundary', detail: '10 min · Agree on your capacity' },
    ];
    return `<div class="mos-split mos-chat-split ${showDetail ? 'mos-show-detail' : ''}"><aside class="mos-list-pane"><div class="mos-list-heading"><div><span class="mos-kicker">THE PEOPLE BEHIND THE WORK</span><h2>Team chat</h2></div></div><div class="mos-channel-list"><button class="mos-channel ${selectedChannel === 'general' ? 'is-selected' : ''}" data-channel="general" aria-pressed="${selectedChannel === 'general'}"><span class="mos-hash">#</span><span><strong>All activity</strong><small>The office, as it happens</small></span></button>${publicChannels()
      .map(
        (channel) =>
          `<button class="mos-channel mos-public-channel ${selectedChannel === channel ? 'is-selected' : ''}" data-channel="${esc(channel)}" aria-pressed="${selectedChannel === channel}"><span class="mos-hash">#</span><span><strong>${esc(channel.replace(/^#/, ''))}</strong><small>${snapshot.chats.filter((c) => c.channel === channel).length} updates</small></span></button>`,
      )
      .join(
        '',
      )}<span class="mos-channel-caption">DIRECT CONVERSATIONS</span>${snapshot.coworkers.map((c) => `<button class="mos-channel ${selectedChannel === c.id ? 'is-selected' : ''}" data-channel="${esc(c.id)}" aria-pressed="${selectedChannel === c.id}">${avatar(c)}<span><strong>${esc(c.name)}</strong><small>${esc(c.activity)}</small></span><i class="mos-presence ${c.available ? 'is-available' : ''}" title="${c.available ? 'Available' : 'Busy'}"></i></button>`).join('')}</div></aside><article class="mos-detail-pane mos-chat-detail"><button class="mos-back" data-ui="back">${icon('back')} All conversations</button><div class="mos-chat-header">${person ? avatar(person) : '<span class="mos-hash">#</span>'}<div><h2 tabindex="-1">${esc(person?.name || (selectedChannel === 'general' ? 'All activity' : selectedChannel))}</h2><p>${person ? `${esc(person.mood)} · ${esc(person.activity)}` : 'Decisions, handovers and the office’s running conversation.'}</p></div></div>${person ? `<div class="mos-person-context"><p>${esc(person.personality)}</p><span>Trust ${percent(person.trust)} <b>·</b> ${esc(person.ambition)}</span></div>` : ''}<div class="mos-chat-feed" aria-label="Conversation history">${chats.length ? chats.map((c) => `<div class="mos-chat-post ${c.speaker === snapshot.playerName ? 'mos-own-post' : ''}"><div class="mos-chat-post-meta"><strong>${esc(c.speaker)}</strong><time>${esc(c.stamp)}</time>${selectedChannel === 'general' ? `<small>${esc(c.channel)}</small>` : ''}</div><p>${esc(c.body)}</p></div>`).join('') : empty(person ? 'Say something that matters.' : 'A quiet moment.', 'New messages appear as the day unfolds.', 'chat')}</div>${person ? `<div class="mos-compose"><span class="mos-kicker">${isCheckedIn ? 'TODAY’S CHECK-IN IS COMPLETE' : 'START A CONVERSATION'}</span>${isCheckedIn ? '<p class="mos-checkin-note">Give this conversation room. You can still find them in the office for their daily conversation.</p>' : `<div class="mos-topic-grid">${topics.map((topic) => `<button data-chat="${topic.id}" data-npc="${esc(person.id)}"${disabled(snapshot.phase !== 'office')}><strong>${topic.title}</strong><small>${topic.detail}</small></button>`).join('')}</div>`}<p class="mos-fine">One personal check-in per colleague per day. People remember how you treat them.</p></div>` : `<div class="mos-inline-note">${icon('team')} Select a colleague to talk privately. Team updates appear here automatically.</div>`}</article></div>`;
  }
  function calendarHTML(): string {
    return `<div class="mos-page">${sectionHead(`DAY ${snapshot.day} · ${snapshot.time}`, 'Make room for good work.', 'Meetings, commitments and a little protected time to think.')}<div class="mos-calendar-layout"><div class="mos-agenda">${
      snapshot.calendar.length
        ? [...snapshot.calendar]
            .sort(
              (a, b) =>
                (Number.isFinite(minutesAt(a.start)) ? minutesAt(a.start) : 0) -
                (Number.isFinite(minutesAt(b.start)) ? minutesAt(b.start) : 0),
            )
            .map(
              (e) =>
                `<article class="mos-event"><div class="mos-event-time"><strong>${esc(e.start)}</strong><span>${esc(e.end)}</span></div><div class="mos-event-track"><i></i></div><div class="mos-event-content"><span class="mos-kicker">${esc(e.kind)}</span><h3>${esc(e.title)}</h3><p>${esc(e.detail)}</p></div></article>`,
            )
            .join('')
        : empty('Your calendar is clear.', 'Use the day to move your work forward.', 'calendar')
    }</div><aside class="mos-focus-card"><span class="mos-focus-icon">${icon('sun')}</span><span class="mos-kicker">PROTECT YOUR ATTENTION</span><h3>${snapshot.focusScheduled ? 'A little breathing room.' : 'One thing at a time.'}</h3><p>${snapshot.focusScheduled ? 'Your next two self-completed assignments receive an 8% quality multiplier bonus. The team can see your focus commitment.' : 'Spend five minutes planning. Your next two self-completed assignments receive an 8% quality multiplier bonus.'}</p><button class="mos-button mos-button-primary" data-office-action="focus"${disabled(snapshot.focusScheduled || snapshot.phase !== 'office')}>${snapshot.focusScheduled ? icon('check') : icon('calendar')}${snapshot.focusScheduled ? 'Focus scheduled' : 'Schedule focus · 5 min'}</button>${snapshot.phase !== 'office' ? '<span class="mos-fine">Scheduling opens during office hours.</span>' : ''}<div class="mos-focus-summary"><span>Open assignments<strong>${snapshot.tasks.filter((t) => !t.done).length}</strong></span><span>Open situations<strong>${snapshot.cases.filter((c) => c.status === 'open').length}</strong></span></div></aside></div></div>`;
  }
  function taskRow(task: OfficeSnapshot['tasks'][number]): string {
    const kind = isWorkKind(task.action) ? task.action : null;
    return `<div class="mos-task ${task.done ? 'is-done' : ''}"><span class="mos-task-symbol">${task.done ? icon('check') : icon(task.action === 'inbox' ? 'mail' : task.action === 'report' ? 'sheets' : 'work')}</span><div><strong>${esc(task.title)}</strong><small>${task.done ? 'Complete' : task.delegated ? 'A colleague is working on this' : kind ? `${titleCase(kind)} · ${['printer', 'meeting', 'archive'].includes(kind) ? 'Walk to the station' : 'At your desk'}` : 'Office assignment'}</small></div>${task.done ? '<span class="mos-tag mos-tag-done">Done</span>' : task.delegated ? '<span class="mos-tag">Delegated</span>' : kind ? `<button class="mos-button mos-button-compact" data-work="${kind}"${disabled(snapshot.phase !== 'office')}>Open ${icon('arrow')}</button>` : ''}</div>`;
  }
  function workHTML(): string {
    return `<div class="mos-page">${sectionHead('PROJECT ROOM', 'The work, and everything around it.', 'Finish your assignments. Decide how to handle the situations that no checklist can solve.')}<div class="mos-work-layout"><section><div class="mos-subhead mos-row-head"><h3>Today’s assignments</h3><span>${snapshot.tasks.filter((t) => t.done).length} / ${snapshot.tasks.length} complete</span></div><div class="mos-tasks">${snapshot.tasks.length ? snapshot.tasks.map(taskRow).join('') : empty('No assignments waiting.', 'You have room to connect, explore, or call it a day.', 'work')}</div></section><aside class="mos-office-map"><span class="mos-kicker">ACROSS THE OFFICE</span><h3>Go where the work is.</h3><p>A change of room can change the conversation.</p>${(['studio', 'operations', 'terrace'] as Department[]).map((d, i) => `<button data-travel="${d}" class="mos-department ${snapshot.department === d ? 'is-current' : ''}"${disabled(snapshot.phase !== 'office')}><span><small>0${i + 1}</small><strong>${titleCase(d)}</strong></span>${snapshot.department === d ? '<span class="mos-you-are-here">YOU ARE HERE</span>' : icon('arrow')}</button>`).join('')}</aside></div><div class="mos-subhead"><h3>Live situations</h3><p>Different solutions lead to different consequences.</p></div><div class="mos-cases">${snapshot.cases.length ? snapshot.cases.map((c) => `<article data-case-record="${esc(c.id)}" class="mos-case ${c.status !== 'open' ? 'is-resolved' : ''}"><div class="mos-case-meta"><span class="mos-kicker">${esc(c.department)} · ${esc(c.deadline)}</span><span class="mos-tag ${c.status === 'resolved' ? 'mos-tag-done' : c.status === 'missed' ? 'mos-tag-warn' : ''}">${titleCase(c.status)}</span></div><h3>${esc(c.title)}</h3><p>${esc(c.summary)}</p>${c.consequence ? `<div class="mos-consequence">${icon(c.status === 'missed' ? 'clock' : 'check')}<span>${esc(c.consequence)}</span></div>` : ''}${c.status === 'open' ? `${snapshot.department !== c.department ? `<button class="mos-location-link" data-travel="${esc(c.department)}"${disabled(snapshot.phase !== 'office')}>${icon('place')} Visit ${esc(titleCase(c.department))} ${icon('arrow')}</button>` : ''}${choicesHTML(c.choices, 'case', c.id)}` : ''}</article>`).join('') : empty('Nothing unexpected. Yet.', 'Office situations arrive as your story develops.', 'work')}</div></div>`;
  }
  function teamHTML(): string {
    const m = snapshot.management;
    const eligible = snapshot.tasks.filter((t) => !t.done && !t.delegated && isWorkKind(t.action));
    if (!eligible.some((t) => t.id === selectedTask)) selectedTask = eligible[0]?.id || '';
    if (!snapshot.coworkers.some((c) => c.id === selectedNpc))
      selectedNpc = snapshot.coworkers[0]?.id || '';
    const colleague = snapshot.coworkers.find((c) => c.id === selectedNpc);
    const delegationCap = m.level === 'Department head' ? 4 : 2;
    const delegateReason =
      snapshot.phase !== 'office'
        ? 'Available next shift'
        : m.delegated.length >= delegationCap
          ? `${delegationCap} handovers are already assigned today`
          : m.budget < 12
            ? 'Requires $12 team budget'
            : colleague && !colleague.available
              ? 'This colleague is at capacity'
              : colleague && colleague.trust < 20
                ? 'Build at least 20 trust first'
                : colleague && colleague.rivalry > 75
                  ? 'Repair your rivalry before delegating'
                  : '';
    const negotiateReason =
      snapshot.phase !== 'office'
        ? 'Available next shift'
        : m.negotiated
          ? 'Today’s deadline has already been renegotiated'
          : !snapshot.cases.some((c) => c.status === 'open')
            ? 'No open situation to extend'
            : m.clientConfidence < 35
              ? 'Requires 35 client confidence'
              : m.budget < 20
                ? 'Requires $20 team budget'
                : '';
    return `<div class="mos-page">${sectionHead(m.unlocked ? 'YOUR TEAM, YOUR RESPONSIBILITY' : 'PEOPLE & POSSIBILITIES', 'Good work is a team sport.', m.briefing)}<div class="mos-management-metrics"><div><span>Team morale</span><strong>${percent(m.morale)}<small>/100</small></strong></div><div><span>Client confidence</span><strong>${percent(m.clientConfidence)}<small>/100</small></strong></div><div><span>Team budget</span><strong>${currency(m.budget)}</strong></div></div><div class="mos-team-grid">${snapshot.coworkers.map((c) => `<article class="mos-colleague"><div class="mos-colleague-heading">${avatar(c)}<div><h3>${esc(c.name)}</h3><span>${esc(c.role)}</span></div><span class="mos-tag">${esc(c.mood)}</span></div><p>${esc(c.personality)}</p><div class="mos-colleague-ambition"><span>WORKING TOWARD</span>${esc(c.ambition)}</div><div class="mos-meter-label"><span>Workload</span><strong>${percent(c.workload)}%</strong></div><div class="mos-meter ${c.workload > 75 ? 'is-high' : ''}"><i style="width:${percent(c.workload)}%"></i></div><div class="mos-relationship-stats"><span>Trust <strong>${percent(c.trust)}</strong></span><span>Connection <strong>${percent(c.relationship)}</strong></span><span>Rivalry <strong>${percent(c.rivalry)}</strong></span></div>${c.memories.length ? `<p class="mos-memory">“${esc(c.memories[c.memories.length - 1])}”</p>` : ''}<button class="mos-person-link" data-person="${esc(c.id)}">Open conversation ${icon('arrow')}</button></article>`).join('')}</div>${
      !m.unlocked
        ? `<div class="mos-locked"><span>${icon('lock')}</span><div><h3>More responsibility comes with your next chapters.</h3><p>Delegation, budgets and office policy unlock as your career progresses. Keep building good work and working relationships.</p><small>Current role: ${esc(snapshot.career)}</small></div></div>`
        : `<div class="mos-management-layout"><section class="mos-management-card"><span class="mos-kicker">DELEGATION</span><h3>Give the right person the right work.</h3><p>Each handover takes 6 minutes and $12 team budget. Delegate up to ${delegationCap} assignments per shift.</p>${eligible.length ? `<label class="mos-field-label" for="mos-delegate-task">Assignment</label><select id="mos-delegate-task" data-select="task">${eligible.map((t) => `<option value="${esc(t.id)}"${t.id === selectedTask ? ' selected' : ''}>${esc(t.title)}</option>`).join('')}</select><label class="mos-field-label" for="mos-delegate-person">Colleague</label><select id="mos-delegate-person" data-select="npc">${snapshot.coworkers.map((c) => `<option value="${esc(c.id)}"${c.id === selectedNpc ? ' selected' : ''}>${esc(c.name)} · ${esc(c.role)} · ${percent(c.workload)}% workload</option>`).join('')}</select>${colleague ? `<div class="mos-delegate-context"><strong>${esc(colleague.name)} · ${esc(colleague.role)}</strong><span>Trust ${percent(colleague.trust)} · ${esc(colleague.mood)}</span></div>` : ''}<button class="mos-button mos-button-primary" data-office-action="delegate"${disabled(!selectedTask || !selectedNpc || !!delegateReason)}>${delegateReason ? 'Unavailable' : 'Delegate assignment'} ${icon('arrow')}</button>${delegateReason ? `<p class="mos-fine">${esc(delegateReason)}</p>` : ''}` : empty('Your team has its assignments.', 'No unassigned work is available to delegate.')}<div class="mos-delegated-list">${m.delegated.map((d) => `<div><span>${icon(d.status === 'complete' ? 'check' : 'clock')}</span><p><strong>${esc(d.title)}</strong><small>${esc(d.npcName)} · ${d.status === 'complete' ? `Completed at ${Math.round(d.quality * 100)}% quality` : `Due ${esc(d.due)}`}</small></p></div>`).join('')}</div></section><section class="mos-management-card"><span class="mos-kicker">OFFICE CULTURE</span><h3>Set the tone.</h3><p>${esc(m.culture)}</p><div class="mos-policies">${(
            [
              {
                id: 'balanced',
                title: 'Sustainable pace',
                detail: 'Protect wellbeing and steady delivery.',
              },
              { id: 'craft', title: 'Careful craft', detail: 'Make quality the team’s priority.' },
              {
                id: 'growth',
                title: 'Ambitious growth',
                detail: 'Pursue stronger commercial results.',
              },
            ] as const
          )
            .map(
              (p) =>
                `<button data-policy="${p.id}" class="${m.policy === p.id ? 'is-selected' : ''}" aria-pressed="${m.policy === p.id}"${disabled(snapshot.phase !== 'office' || m.policy === p.id)}><span><strong>${p.title}</strong><small>${p.detail}</small></span>${m.policy === p.id ? icon('check') : ''}</button>`,
            )
            .join(
              '',
            )}</div><div class="mos-budget"><h3>Give the team a realistic deadline.</h3><p>Extend today’s open case by up to 75 minutes. Costs $20 team budget and 10 minutes; requires 35 client confidence.</p><button class="mos-button" data-office-action="negotiate"${disabled(!!negotiateReason)}>${m.negotiated ? 'Deadline extended' : 'Negotiate deadline'} ${icon(m.negotiated ? 'check' : 'arrow')}</button>${negotiateReason ? `<p class="mos-fine">${esc(negotiateReason)}</p>` : ''}</div></section></div>`
    }</div>`;
  }
  function sheetNumbers(): {
    total: number;
    capacity: number;
    remaining: number;
    done: number;
    open: number;
    reserved: number;
  } {
    const total = sheetRows.reduce((sum, row) => sum + row.units * row.minutes, 0);
    const now = minutesAt(snapshot.time);
    // Coworkers' routines and asynchronous handovers do not consume the player's capacity.
    // Merge real personal reservations so overlapping commitments are counted only once.
    const intervals = snapshot.calendar
      .filter(
        (e) =>
          ![
            'Team routine',
            'Delegated',
            'Delivered',
            'resolved',
            'missed',
            'Focus',
            'Shift',
          ].includes(e.kind),
      )
      .map((e) => [Math.max(now, minutesAt(e.start)), Math.min(1020, minutesAt(e.end))])
      .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
      .sort((a, b) => a[0] - b[0]);
    let reserved = 0,
      lastEnd = now;
    for (const [start, end] of intervals) {
      reserved += Math.max(0, end - Math.max(start, lastEnd));
      lastEnd = Math.max(lastEnd, end);
    }
    const capacity = snapshot.phase === 'office' ? Math.max(0, 17 * 60 - now - reserved) : 0;
    return {
      total,
      capacity,
      remaining: capacity - total,
      done: snapshot.tasks.filter((t) => t.done).length,
      open: snapshot.tasks.filter((t) => !t.done).length,
      reserved,
    };
  }
  function sheetsHTML(): string {
    if (sheetDay !== snapshot.day) {
      sheetDay = snapshot.day;
      sheetRows = sheetDefaults();
      saveSheet();
    }
    const n = sheetNumbers();
    return `<div class="mos-page mos-sheet-page">${sectionHead(`MERIDIAN SHEETS · DAY ${snapshot.day}`, 'Can this day actually fit?', 'A working capacity plan. Edit the quantity and minutes per unit; the formulas update as you plan.')}<div class="mos-sheet-toolbar"><span>${icon('sheets')} Capacity plan <small>Day ${snapshot.day}</small></span><button class="mos-button mos-button-compact" data-ui="reset-sheet">Sync today’s open tasks</button></div><div class="mos-formula-bar"><span>Σ</span><code>Total = SUM(planned units × minutes per unit)</code></div><div class="mos-sheet-scroll"><table class="mos-sheet"><caption class="mos-sr-only">Editable daily capacity plan. Planned units and minutes per unit are editable; total minutes are calculated.</caption><thead><tr><th scope="col">#</th><th scope="col">A · Assignment</th><th scope="col">B · Units</th><th scope="col">C · Min / unit</th><th scope="col">D · Minutes</th></tr></thead><tbody>${sheetRows.map((row, i) => `<tr><th scope="row">${i + 1}</th><td>${esc(row.title)}</td><td><input type="number" inputmode="decimal" min="0" max="20" step="0.5" value="${row.units}" data-sheet-row="${esc(row.id)}" data-sheet-field="units" aria-label="Planned units for ${esc(row.title)}"></td><td><input type="number" inputmode="numeric" min="0" max="480" step="5" value="${row.minutes}" data-sheet-row="${esc(row.id)}" data-sheet-field="minutes" aria-label="Minutes per unit for ${esc(row.title)}"></td><td class="mos-formula-cell" data-sheet-total="${esc(row.id)}" title="=B${i + 1}*C${i + 1}">${Math.round(row.units * row.minutes)}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">Σ</th><td colspan="3">Planned work</td><td data-sheet-sum>${Math.round(n.total)}</td></tr></tfoot></table>${!sheetRows.length ? '<div class="mos-inline-note">All assignments are complete. There is no remaining work to plan.</div>' : ''}</div><div class="mos-sheet-bottom"><div class="mos-sheet-capacity"><div><span>Available office time</span><strong data-sheet-capacity>${Math.round(n.capacity)} min</strong></div><div><span>Planned work</span><strong data-sheet-planned>${Math.round(n.total)} min</strong></div><div class="${n.remaining < 0 ? 'is-overbooked' : ''}" data-sheet-balance-row><span data-sheet-balance-label>${n.remaining < 0 ? 'Over capacity' : 'Uncommitted time'}</span><strong data-sheet-balance>${Math.abs(Math.round(n.remaining))} min</strong></div><p>Available time = minutes until 17:00 − remaining personal commitments and decision windows. Overlapping reservations count once; coworkers’ routines and delegated work do not block your time. Durations are estimates.</p></div><aside class="mos-sheet-context"><span class="mos-kicker">FROM YOUR LIVE WORKSPACE</span><span>Open assignments<strong>${n.open}</strong></span><span>Finished assignments<strong>${n.done}</strong></span><span>Open situations<strong>${snapshot.cases.filter((c) => c.status === 'open').length}</strong></span><span>Your reservations<strong>${Math.round(n.reserved)} min</strong></span><span>Team budget<strong>${currency(snapshot.management.budget)}</strong></span><button class="mos-person-link" data-app="${snapshot.management.unlocked ? 'team' : 'calendar'}">${snapshot.management.unlocked ? 'Review delegation options' : 'Review your calendar'} ${icon('arrow')}</button></aside></div><div class="mos-sheet-actions"><button class="mos-button mos-button-primary" data-office-action="focus"${disabled(snapshot.focusScheduled || snapshot.phase !== 'office')}>${snapshot.focusScheduled ? 'Focus already protected' : 'Protect this plan · 5 min'} ${icon(snapshot.focusScheduled ? 'check' : 'calendar')}</button><button class="mos-button" data-work="report"${disabled(snapshot.phase !== 'office')}>Prepare a report ${icon('arrow')}</button></div><p class="mos-fine mos-sheet-disclaimer">This is your planning sheet. Editing it does not finish assignments or change the team’s budget. ${sheetSaved ? 'Plans are kept on this browser for today.' : 'Browser storage is unavailable; this plan lasts for this session.'}</p></div>`;
  }
  function journalHTML(): string {
    const entries = [...snapshot.journal].reverse();
    return `<div class="mos-page">${sectionHead('A RECORD OF WHAT MATTERED', 'Some things stay with people.', 'Your decisions, their consequences, and the moments that follow you into the next day.')}<div class="mos-journal">${entries.length ? entries.map((e, i) => `<article class="mos-journal-entry"><aside><span>DAY</span><strong>${e.day}</strong><i></i></aside><div><span class="mos-kicker">${i === 0 ? 'LATEST ENTRY' : 'YOUR STORY'}</span><h3>${esc(e.title)}</h3><p>${esc(e.body)}</p></div></article>`).join('') : empty('The story is still unwritten.', 'Reply to a message, help a colleague, or make a difficult decision. The consequences will find their way here.', 'journal')}</div></div>`;
  }
  function render(): void {
    if (disposed) return;
    const focused =
      document.activeElement instanceof HTMLElement && shell.contains(document.activeElement)
        ? document.activeElement
        : null;
    const focusData = focused ? { id: focused.id, data: { ...focused.dataset } } : null;
    const scroll = [
      ...shell.querySelectorAll<HTMLElement>(
        '.mos-app-content,.mos-detail-pane,.mos-list-pane,.mos-chat-feed',
      ),
    ].map((el) => ({ className: el.className, top: el.scrollTop }));
    snapshot = bridge.getSnapshot();
    const countUnread = snapshot.messages.filter((m) => !m.read).length;
    const countCases = snapshot.cases.filter((c) => c.status === 'open').length;
    const app = APPS.find((a) => a.id === active)!;
    const pages: Record<ComputerApp, () => string> = {
      mail: mailHTML,
      chat: chatHTML,
      calendar: calendarHTML,
      work: workHTML,
      team: teamHTML,
      journal: journalHTML,
      sheets: sheetsHTML,
    };
    shell.innerHTML = `<header class="mos-topbar"><span class="mos-brand"><b>M.</b> <strong>meridian<span>OS</span></strong></span><span class="mos-session">${esc(snapshot.playerName)} <i>·</i> ${esc(snapshot.career)}</span><div class="mos-topbar-end"><span class="mos-system-time">DAY ${snapshot.day} <b>${esc(snapshot.time)}</b></span><button class="mos-exit" data-ui="close" aria-label="Leave computer">${icon('close')}</button></div></header><div class="mos-shell"><nav class="mos-apps" aria-label="Computer apps">${APPS.map((a) => `<button data-app="${a.id}" class="mos-app ${active === a.id ? 'is-active' : ''}" aria-current="${active === a.id ? 'page' : 'false'}">${icon(a.glyph)}<span>${a.label}</span>${a.id === 'mail' && countUnread ? `<b>${countUnread}</b>` : a.id === 'work' && countCases ? `<b>${countCases}</b>` : ''}</button>`).join('')}${options.onProjects ? `<button class="mos-app" data-ui="projects">${icon('calendar')}<span>Projects</span></button>` : ''}${options.onPolitics ? `<button class="mos-app" data-ui="politics">${icon('work')}<span>Promotion</span></button>` : ''}<span class="mos-rail-note">THOUGHTFUL<br>WORK, TOGETHER.</span></nav><main class="mos-main" aria-label="${esc(app.label)}"><div class="mos-app-titlebar"><span>${icon(app.glyph)} ${app.label}</span><small>MERIDIAN STUDIO</small></div>${localNotice ? `<div class="mos-notice ${localNoticeTone === 'bad' ? 'is-error' : ''}" role="status"><span>${icon(localNoticeTone === 'bad' ? 'clock' : 'check')}${esc(localNotice)}</span><button data-ui="dismiss-notice" aria-label="Dismiss message">${icon('close')}</button></div>` : ''}<div class="mos-app-content">${pages[active]()}</div></main></div><footer class="mos-statusbar"><span><i></i> ${snapshot.phase === 'office' ? 'Office hours' : 'Evening access'}</span><span>Day ${snapshot.day} · Your choices carry forward</span></footer>`;
    for (const saved of renderedApp === active ? scroll : []) {
      const el = [
        ...shell.querySelectorAll<HTMLElement>(
          '.mos-app-content,.mos-detail-pane,.mos-list-pane,.mos-chat-feed',
        ),
      ].find((el) => el.className === saved.className);
      if (el) el.scrollTop = saved.top;
    }
    renderedApp = active;
    if (focusData) {
      const replacement = [...shell.querySelectorAll<HTMLElement>('button,input,select')].find(
        (el) =>
          focusData.id
            ? el.id === focusData.id
            : Object.keys(focusData.data).length > 0 &&
              Object.entries(focusData.data).every(([key, value]) => el.dataset[key] === value),
      );
      if (replacement && !replacement.matches(':disabled') && replacement.offsetParent !== null)
        replacement.focus({ preventScroll: true });
      else shell.querySelector<HTMLElement>('.mos-app.is-active')?.focus({ preventScroll: true });
    }
  }

  function handleClick(event: MouseEvent): void {
    if (disposed) return;
    const target = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!target || !shell.contains(target) || target.disabled) return;
    const d = target.dataset;
    if (d.app) {
      active = d.app as ComputerApp;
      showDetail = false;
      localNotice = '';
      render();
      return;
    }
    if (d.ui === 'projects') {
      options.onProjects?.();
      return;
    }
    if (d.ui === 'politics') {
      options.onPolitics?.();
      return;
    }
    if (d.ui === 'close') {
      options.onClose();
      return;
    }
    if (d.ui === 'back') {
      showDetail = false;
      render();
      shell
        .querySelector<HTMLElement>(
          active === 'mail' ? '.mos-message.is-selected' : '.mos-channel.is-selected',
        )
        ?.focus({ preventScroll: true });
      return;
    }
    if (d.ui === 'open-case') {
      active = 'work';
      showDetail = false;
      render();
      const target = [...shell.querySelectorAll<HTMLElement>('[data-case-record]')].find(
        (el) => el.dataset.caseRecord === selectedMail,
      );
      if (target) {
        target.scrollIntoView({ block: 'start', behavior: 'smooth' });
        target.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
      }
      return;
    }
    if (d.ui === 'unread') {
      onlyUnread = !onlyUnread;
      render();
      return;
    }
    if (d.ui === 'dismiss-notice') {
      localNotice = '';
      render();
      return;
    }
    if (d.ui === 'reset-sheet') {
      sheetRows = sheetDefaults();
      sheetDay = snapshot.day;
      saveSheet();
      render();
      return;
    }
    if (d.mail) {
      selectedMail = d.mail;
      showDetail = true;
      const message = snapshot.messages.find((m) => m.id === d.mail);
      if (message && !message.read) {
        const r = bridge.act({ type: 'read', id: d.mail });
        if (!r.ok) options.onResult(r);
      }
      if (!disposed) {
        render();
        if (matchMedia('(max-width: 700px)').matches)
          shell
            .querySelector<HTMLElement>('.mos-letter-heading h2')
            ?.focus({ preventScroll: true });
      }
      return;
    }
    if (d.channel) {
      selectedChannel = d.channel;
      showDetail = true;
      render();
      if (matchMedia('(max-width: 700px)').matches)
        shell.querySelector<HTMLElement>('.mos-chat-header h2')?.focus({ preventScroll: true });
      const feed = shell.querySelector('.mos-chat-feed');
      if (feed) feed.scrollTop = feed.scrollHeight;
      return;
    }
    if (d.person) {
      active = 'chat';
      selectedChannel = d.person;
      showDetail = true;
      localNotice = '';
      render();
      return;
    }
    if (d.work && isWorkKind(d.work)) {
      options.onWork(d.work);
      return;
    }
    if (d.travel) {
      options.onTravel(d.travel as Department);
      return;
    }
    if (d.chat && d.npc) {
      perform({
        type: 'chat',
        npcId: d.npc,
        topic: d.chat as 'help' | 'credit' | 'coffee' | 'boundary',
      });
      return;
    }
    if (d.policy) {
      perform({ type: 'policy', policy: d.policy as 'balanced' | 'craft' | 'growth' });
      return;
    }
    if (d.officeAction === 'reply' || d.officeAction === 'case') {
      perform({ type: d.officeAction, id: d.id!, choice: d.choice! });
      return;
    }
    if (d.officeAction === 'focus') {
      perform({ type: 'focus' });
      return;
    }
    if (d.officeAction === 'negotiate') {
      perform({ type: 'negotiate' });
      return;
    }
    if (d.officeAction === 'delegate' && selectedTask && selectedNpc) {
      perform({ type: 'delegate', taskId: selectedTask, npcId: selectedNpc });
    }
  }
  function handleChange(event: Event): void {
    if (disposed) return;
    const input = event.target as HTMLInputElement;
    if (event.type === 'input' && input.dataset.select) return;
    if (input.dataset.select === 'task') {
      selectedTask = input.value;
      render();
      return;
    }
    if (input.dataset.select === 'npc') {
      selectedNpc = input.value;
      render();
      return;
    }
    if (input.dataset.sheetRow) {
      const row = sheetRows.find((r) => r.id === input.dataset.sheetRow);
      const field = input.dataset.sheetField as 'units' | 'minutes';
      if (!row || !['units', 'minutes'].includes(field)) return;
      const value = Number(input.value);
      row[field] = Number.isFinite(value)
        ? Math.max(0, Math.min(field === 'units' ? 20 : 480, value))
        : 0;
      if (event.type === 'change') input.value = String(row[field]);
      saveSheet();
      updateSheetValues();
    }
  }
  function updateSheetValues(): void {
    const n = sheetNumbers();
    shell.querySelectorAll<HTMLElement>('[data-sheet-total]').forEach((cell) => {
      const row = sheetRows.find((r) => r.id === cell.dataset.sheetTotal);
      if (row) cell.textContent = String(Math.round(row.units * row.minutes));
    });
    const set = (selector: string, text: string) => {
      const el = shell.querySelector(selector);
      if (el) el.textContent = text;
    };
    set('[data-sheet-sum]', String(Math.round(n.total)));
    set('[data-sheet-planned]', `${Math.round(n.total)} min`);
    set('[data-sheet-balance]', `${Math.abs(Math.round(n.remaining))} min`);
    set('[data-sheet-balance-label]', n.remaining < 0 ? 'Over capacity' : 'Uncommitted time');
    shell
      .querySelector('[data-sheet-balance-row]')
      ?.classList.toggle('is-overbooked', n.remaining < 0);
  }
  function handleKey(event: KeyboardEvent): void {
    // The outer game owns Escape and focus trapping. Keep typing out of its movement controls.
    if (
      (event.target as Element).matches('input,select,textarea') &&
      !['Escape', 'Tab'].includes(event.key)
    )
      event.stopPropagation();
  }
  shell.addEventListener('click', handleClick);
  shell.addEventListener('change', handleChange);
  shell.addEventListener('input', handleChange);
  shell.addEventListener('keydown', handleKey);
  render();
  return () => {
    if (disposed) return;
    disposed = true;
    saveSheet();
    shell.removeEventListener('click', handleClick);
    shell.removeEventListener('change', handleChange);
    shell.removeEventListener('input', handleChange);
    shell.removeEventListener('keydown', handleKey);
    container.classList.remove('mos-host');
    shell.remove();
  };
}
