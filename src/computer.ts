import { createLiveRegion } from './a11y-ui';
import type {
  CoworkerView,
  OfficeAction,
  OfficeBridge,
  OfficeChoice,
  OfficeSnapshot,
} from './office-contract';
import {
  type AggregatedSchedule,
  aggregateSchedule,
  type ScheduleActionTarget,
  type ScheduleEntry,
} from './schedule-aggregator';
import type { ActionResult } from './simulation';
import type { WorkdayTab } from './workday-bridge';
import './computer.css';

export type ComputerApp = 'mail' | 'chat' | 'calendar' | 'journal';
export interface ComputerOptions {
  onResult: (result: ActionResult) => void;
  onClose: () => void;
  initialApp?: ComputerApp;
  initialChannel?: string;
  onWorkdayDesk?: (tab?: WorkdayTab) => void;
  onPolitics?: () => void;
  onProjects?: () => void;
  onFloor?: () => void;
  onEvening?: () => void;
  getSchedule?: () => AggregatedSchedule;
}
const APPS: { id: ComputerApp; label: string; glyph: string }[] = [
  { id: 'mail', label: 'Mail', glyph: 'mail' },
  { id: 'chat', label: 'Team chat', glyph: 'chat' },
  { id: 'calendar', label: 'Calendar', glyph: 'calendar' },
  { id: 'journal', label: 'Journal', glyph: 'journal' },
];
const GLYPHS: Record<string, string> = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
  chat: '<path d="M4 4h16v12H9l-5 4V4Z"/><path d="M8 8h8M8 12h5"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 10h18M7 14h3M14 14h3M7 17h3"/>',
  work: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12h18M10 12v3h4v-3"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 6"/>',
  journal: '<path d="M5 3h14v18H5zM5 7H3M5 12H3M5 17H3M9 7h6M9 11h6M9 15h4"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  back: '<path d="m14 6-6 6 6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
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
const avatar = (person: Pick<CoworkerView, 'name' | 'color'>): string =>
  `<span class="mos-avatar" style="--mos-avatar:${/^#[\da-f]{3,8}$/i.test(person.color) ? person.color : '#758774'}">${esc(person.name.slice(0, 1))}</span>`;
const disabled = (condition: boolean): string => (condition ? ' disabled' : '');

/** Mount Meridian OS focused on communications (Mail, Team chat, Calendar, Journal) with one link to the Workday Desk. */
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
  let selectedChannel = options.initialChannel || 'general';
  let showDetail = !!options.initialChannel;
  let localNotice = '';
  let localNoticeTone = 'good';
  let onlyUnread = false;

  let schedule: AggregatedSchedule = options.getSchedule
    ? options.getSchedule()
    : aggregateSchedule({ office: snapshot });
  let selectedCalendarDay = snapshot.day;
  container.classList.add('mos-host');
  const shell = document.createElement('section');
  shell.className = 'mos';
  shell.setAttribute('aria-label', 'Meridian OS workstation');
  container.replaceChildren(shell);
  const liveRegion = createLiveRegion(container);

  function perform(action: OfficeAction): void {
    if (disposed) return;
    const r = bridge.act(action);
    if (disposed) return;
    localNotice = r.message || r.title;
    localNoticeTone = r.ok ? 'good' : 'bad';
    liveRegion.announce(localNotice);
    options.onResult(r);
    if (!disposed) {
      render();
      if (action.type === 'chat') {
        const feed = shell.querySelector('.mos-chat-feed');
        if (feed) feed.scrollTop = feed.scrollHeight;
      }
    }
  }
  function choicesHTML(choices: OfficeChoice[], type: 'reply' | 'case', id: string): string {
    return `<div class="mos-choices">${choices
      .map(
        (c, i) =>
          `<button class="mos-choice" data-office-action="${type}" data-id="${esc(id)}" data-choice="${esc(c.id)}"${disabled(!!c.disabled)}><span class="mos-choice-index">${String(i + 1).padStart(2, '0')}</span><span><strong>${esc(c.label)}</strong><small>${esc(c.detail)}</small>${c.disabled && c.reason ? `<em>${esc(c.reason)}</em>` : ''}</span>${icon('arrow')}</button>`,
      )
      .join('')}</div>`;
  }
  function empty(title: string, body: string, glyph = 'check'): string {
    return `<div class="mos-empty">${icon(glyph)}<h3>${esc(title)}</h3><p>${esc(body)}</p></div>`;
  }
  function sectionHead(kicker: string, title: string, body = ''): string {
    return `<div class="mos-section-head"><span class="mos-kicker">${esc(kicker)}</span><h2>${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}</div>`;
  }
  function mailStatus(message: OfficeSnapshot['messages'][number]): string {
    if (!message.resolved) return message.tag || 'Inbox';
    if (message.tag.toLowerCase().includes('missed')) return 'Deadline missed';
    return message.reply ? 'Decision recorded' : 'Read only';
  }
  function mailHTML(): string {
    const messages = onlyUnread ? snapshot.messages.filter((m) => !m.read) : snapshot.messages;
    const selected = snapshot.messages.find((m) => m.id === selectedMail);
    return `<div class="mos-split ${showDetail ? 'mos-show-detail' : ''}"><aside class="mos-list-pane"><div class="mos-list-heading"><div><span class="mos-kicker">CORRESPONDENCE</span><h2>Inbox<span>${snapshot.messages.length}</span></h2></div><button class="mos-filter ${onlyUnread ? 'is-active' : ''}" data-ui="unread" aria-pressed="${onlyUnread}">${onlyUnread ? 'Show all' : 'Unread'}</button></div><div class="mos-message-list">${
      messages.length
        ? messages
            .map(
              (m) =>
                `<button class="mos-message ${m.id === selectedMail ? 'is-selected' : ''} ${!m.read ? 'is-unread' : ''}" data-mail="${esc(m.id)}" aria-pressed="${m.id === selectedMail}"><span class="mos-message-meta"><strong>${esc(m.sender)}</strong><time>${esc(m.time)}</time></span><span class="mos-message-subject">${esc(m.subject)}</span><span class="mos-message-preview">${esc(m.body)}</span><span class="mos-tag ${m.resolved ? 'mos-tag-done' : ''}">${esc(mailStatus(m))}</span></button>`,
            )
            .join('')
        : empty(
            'All caught up.',
            'No unread messages. Switch to all mail to revisit a conversation.',
            'mail',
          )
    }</div></aside><article class="mos-detail-pane"><button class="mos-back" data-ui="back">${icon('back')} Back to inbox</button>${
      selected
        ? `<div class="mos-letter-heading"><span class="mos-kicker">${esc(selected.tag || 'MERIDIAN INTERNAL')}</span><h2 tabindex="-1">${esc(selected.subject)}</h2><div class="mos-letter-address"><span><strong>${esc(selected.sender)}</strong><small>To ${esc(snapshot.playerName)} · ${esc(selected.time)}</small></span>${selected.resolved ? `<span class="mos-tag mos-tag-done">${icon('check')} ${esc(mailStatus(selected))}</span>` : ''}</div></div><div class="mos-letter-body">${esc(
            selected.body,
          )
            .split('\n')
            .map((p) => (p ? `<p>${p}</p>` : '<br>'))
            .join(
              '',
            )}</div>${selected.reply ? `<div class="mos-reply-record"><span class="mos-kicker">RECORDED OUTCOME</span><p>${esc(selected.reply)}</p></div>` : ''}${
            !selected.resolved && selected.choices.length
              ? `<div class="mos-subhead"><h3>How will you respond?</h3><p>Your reply becomes part of this office’s story.</p></div>${
                  options.onWorkdayDesk && snapshot.cases.some((c) => c.id === selected.id)
                    ? `<button class="mos-location-link" data-ui="workday-queue">Open Workday Desk queue ${icon('arrow')}</button>`
                    : ''
                }${choicesHTML(selected.choices, 'reply', selected.id)}`
              : !selected.resolved
                ? `<div class="mos-inline-note">${icon('mail')} This message is for your information. No reply needed.</div>`
                : ''
          }`
        : empty(
            'Your correspondence, in one place.',
            'Select a message to read it and choose a reply.',
            'mail',
          )
    }</article></div>`;
  }
  function publicChannels(): string[] {
    const names = new Set(['#studio', '#team', '#decisions', '#operations']);
    for (const chat of snapshot.chats) {
      if (
        !snapshot.coworkers.some(
          (c) => c.id === chat.channel || c.name.toLowerCase() === chat.channel.toLowerCase(),
        )
      ) {
        names.add(chat.channel);
      }
    }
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
      .join('')}<span class="mos-channel-caption">DIRECT CONVERSATIONS</span>${snapshot.coworkers
      .map(
        (c) =>
          `<button class="mos-channel ${selectedChannel === c.id ? 'is-selected' : ''}" data-channel="${esc(c.id)}" aria-pressed="${selectedChannel === c.id}">${avatar(c)}<span><strong>${esc(c.name)}</strong><small>${esc(c.activity)}</small></span><i class="mos-presence ${c.available ? 'is-available' : ''}" title="${c.available ? 'Available' : 'Busy'}"></i></button>`,
      )
      .join(
        '',
      )}</div></aside><article class="mos-detail-pane mos-chat-detail"><button class="mos-back" data-ui="back">${icon('back')} All conversations</button><div class="mos-chat-header">${person ? avatar(person) : '<span class="mos-hash">#</span>'}<div><h2 tabindex="-1">${esc(person?.name || (selectedChannel === 'general' ? 'All activity' : selectedChannel))}</h2><p>${person ? `${esc(person.mood)} · ${esc(person.activity)}` : 'Decisions, handovers and the office’s running conversation.'}</p></div></div>${
      person
        ? `<div class="mos-person-context"><p>${esc(person.personality)}</p><span>Trust ${percent(person.trust)} <b>·</b> ${esc(person.ambition)}</span></div>`
        : ''
    }<div class="mos-chat-feed" role="region" aria-label="Conversation history">${
      chats.length
        ? chats
            .map(
              (c) =>
                `<div class="mos-chat-post ${c.speaker === snapshot.playerName ? 'mos-own-post' : ''}"><div class="mos-chat-post-meta"><strong>${esc(c.speaker)}</strong><time>${esc(c.stamp)}</time>${selectedChannel === 'general' ? `<small>${esc(c.channel)}</small>` : ''}</div><p>${esc(c.body)}</p></div>`,
            )
            .join('')
        : empty(
            person ? 'Say something that matters.' : 'A quiet moment.',
            'New messages appear as the day unfolds.',
            'chat',
          )
    }</div>${
      person
        ? `<div class="mos-compose"><span class="mos-kicker">${isCheckedIn ? 'TODAY’S CHECK-IN IS COMPLETE' : 'START A CONVERSATION'}</span>${
            isCheckedIn
              ? '<p class="mos-checkin-note">Give this conversation room. You can still find them in the office for their daily conversation.</p>'
              : `<div class="mos-topic-grid">${topics
                  .map(
                    (topic) =>
                      `<button data-chat="${topic.id}" data-npc="${esc(person.id)}"${disabled(snapshot.phase !== 'office')}><strong>${topic.title}</strong><small>${topic.detail}</small></button>`,
                  )
                  .join('')}</div>`
          }<p class="mos-fine">One personal check-in per colleague per day. People remember how you treat them.</p></div>`
        : `<div class="mos-inline-note">${icon('team')} Select a colleague to talk privately. Team updates appear here automatically.</div>`
    }</article></div>`;
  }
  function canJump(target?: ScheduleActionTarget): boolean {
    if (!target) return false;
    if (target === 'projects') return !!options.onProjects;
    if (target === 'politics') return !!options.onPolitics;
    if (target === 'floor') return !!options.onFloor;
    if (target === 'evening') return !!options.onEvening;
    return false;
  }
  function calendarEventHTML(e: ScheduleEntry): string {
    const jump =
      e.actionTarget && canJump(e.actionTarget)
        ? `<button type="button" class="mos-button mos-button-compact mos-event-jump" data-cal-jump="${esc(e.actionTarget)}">${esc(e.actionLabel || 'Open')} ${icon('arrow')}</button>`
        : '';
    return `<article class="mos-event mos-event-${esc(e.source)}${e.urgent ? ' is-urgent' : ''}"><div class="mos-event-time"><strong>${esc(e.start)}</strong><span>${esc(e.end)}</span></div><div class="mos-event-track"><i></i></div><div class="mos-event-content"><span class="mos-kicker">${esc(e.kind)}</span><h3>${esc(e.title)}</h3><p>${esc(e.detail)}</p>${jump}</div></article>`;
  }
  function calendarHTML(): string {
    if (!schedule.days.includes(selectedCalendarDay)) selectedCalendarDay = snapshot.day;
    const dayEntries = schedule.byDay[selectedCalendarDay] ?? [];
    const dayTabs = schedule.days
      .map((day) => {
        const count = (schedule.byDay[day] ?? []).length;
        const isToday = day === snapshot.day;
        const isActive = day === selectedCalendarDay;
        return `<button type="button" class="mos-day-tab${isActive ? ' is-active' : ''}" data-cal-day="${day}" aria-pressed="${isActive}"><strong>${isToday ? 'Today' : `Day ${day}`}</strong><span>${isToday ? `Day ${day}` : `${count} ${count === 1 ? 'deadline' : 'deadlines'}`}</span></button>`;
      })
      .join('');
    const headingKicker =
      selectedCalendarDay === snapshot.day
        ? `DAY ${snapshot.day} · ${snapshot.time}`
        : `UPCOMING · DAY ${selectedCalendarDay}`;
    return `<div class="mos-page">${sectionHead(headingKicker, 'Make room for good work.', 'Meetings, deadlines, floor timers and evening plans in one view.')}<div class="mos-calendar-days" role="group" aria-label="Select calendar day">${dayTabs}</div><div class="mos-calendar-layout"><div class="mos-agenda">${
      dayEntries.length
        ? dayEntries.map(calendarEventHTML).join('')
        : empty('Your calendar is clear.', 'Use the day to move your work forward.', 'calendar')
    }</div><aside class="mos-focus-card"><span class="mos-focus-icon">${icon('sun')}</span><span class="mos-kicker">SHIFT CAPACITY &amp; FOCUS</span><h3>${snapshot.focusScheduled ? 'Focus is protected.' : 'Plan your shift in one place.'}</h3><p>${snapshot.focusScheduled ? 'Your next two self-completed assignments receive an 8% quality multiplier bonus.' : 'Review combined shift capacity, work quality penalties, and schedule a 5-minute focus block in the Workday Desk.'}</p>${
      options.onWorkdayDesk
        ? `<button class="mos-button mos-button-primary" data-ui="workday-capacity">${icon('work')} Open Capacity &amp; Pace</button>`
        : ''
    }<div class="mos-focus-summary"><span>Open assignments<strong>${snapshot.tasks.filter((t) => !t.done).length}</strong></span><span>Open situations<strong>${snapshot.cases.filter((c) => c.status === 'open').length}</strong></span><span>Scheduled deadlines<strong>${schedule.upcomingExternalCount}</strong></span></div></aside></div></div>`;
  }
  function journalHTML(): string {
    const entries = [...snapshot.journal].reverse();
    return `<div class="mos-page">${sectionHead('A RECORD OF WHAT MATTERED', 'Some things stay with people.', 'Your decisions, their consequences, and the moments that follow you into the next day.')}<div class="mos-journal">${
      entries.length
        ? entries
            .map(
              (e, i) =>
                `<article class="mos-journal-entry"><aside><span>DAY</span><strong>${e.day}</strong><i></i></aside><div><span class="mos-kicker">${i === 0 ? 'LATEST ENTRY' : 'YOUR STORY'}</span><h3>${esc(e.title)}</h3><p>${esc(e.body)}</p></div></article>`,
            )
            .join('')
        : empty(
            'The story is still unwritten.',
            'Reply to a message, help a colleague, or make a difficult decision. The consequences will find their way here.',
            'journal',
          )
    }</div></div>`;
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
    schedule = options.getSchedule
      ? options.getSchedule()
      : aggregateSchedule({ office: snapshot });
    const countUnread = snapshot.messages.filter((m) => !m.read).length;
    const app = APPS.find((a) => a.id === active) || APPS[0];
    active = app.id;
    const pages: Record<ComputerApp, () => string> = {
      mail: mailHTML,
      chat: chatHTML,
      calendar: calendarHTML,
      journal: journalHTML,
    };
    shell.innerHTML = `<header class="mos-topbar"><span class="mos-brand"><b>M.</b> <strong>meridian<span>OS</span></strong></span><span class="mos-session">${esc(snapshot.playerName)} <i>·</i> ${esc(snapshot.career)}</span><div class="mos-topbar-end"><span class="mos-system-time">DAY ${snapshot.day} <b>${esc(snapshot.time)}</b></span><button class="mos-exit" data-ui="close" aria-label="Leave computer">${icon('close')}</button></div></header><div class="mos-shell"><nav class="mos-apps" aria-label="Computer apps">${APPS.map(
      (a) =>
        `<button data-app="${a.id}" class="mos-app ${active === a.id ? 'is-active' : ''}" aria-current="${active === a.id ? 'page' : 'false'}">${icon(a.glyph)}<span>${a.label}</span>${a.id === 'mail' && countUnread ? `<b>${countUnread}</b>` : ''}</button>`,
    ).join(
      '',
    )}${options.onWorkdayDesk ? `<button class="mos-app" data-ui="workday-queue">${icon('work')}<span>Workday Desk</span></button>` : ''}${options.onPolitics ? `<button class="mos-app" data-ui="politics">${icon('team')}<span>Promotion</span></button>` : ''}<span class="mos-rail-note">THOUGHTFUL<br>WORK, TOGETHER.</span></nav><main class="mos-main" aria-label="${esc(app.label)}"><div class="mos-app-titlebar"><span>${icon(app.glyph)} ${app.label}</span><small>MERIDIAN STUDIO</small></div>${localNotice ? `<div class="mos-notice ${localNoticeTone === 'bad' ? 'is-error' : ''}"><span>${icon(localNoticeTone === 'bad' ? 'clock' : 'check')}${esc(localNotice)}</span><button data-ui="dismiss-notice" aria-label="Dismiss message">${icon('close')}</button></div>` : ''}<div class="mos-app-content">${pages[active]()}</div></main></div><footer class="mos-statusbar"><span><i></i> ${snapshot.phase === 'office' ? 'Office hours' : 'Evening access'}</span><span>Day ${snapshot.day} · Your choices carry forward</span></footer>`;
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
      if (replacement && !replacement.matches(':disabled') && replacement.offsetParent !== null) {
        replacement.focus({ preventScroll: true });
      } else {
        shell.querySelector<HTMLElement>('.mos-app.is-active')?.focus({ preventScroll: true });
      }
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
      liveRegion.clear();
      render();
      return;
    }
    if (d.calDay) {
      const dayNum = Number(d.calDay);
      if (Number.isInteger(dayNum)) {
        selectedCalendarDay = dayNum;
        render();
      }
      return;
    }
    if (d.calJump === 'projects') {
      options.onProjects?.();
      return;
    }
    if (d.calJump === 'politics') {
      options.onPolitics?.();
      return;
    }
    if (d.calJump === 'floor') {
      options.onFloor?.();
      return;
    }
    if (d.calJump === 'evening') {
      options.onEvening?.();
      return;
    }
    if (d.ui === 'workday-queue') {
      options.onWorkdayDesk?.('queue');
      return;
    }
    if (d.ui === 'workday-capacity') {
      options.onWorkdayDesk?.('capacity');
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
    if (d.ui === 'unread') {
      onlyUnread = !onlyUnread;
      render();
      return;
    }
    if (d.ui === 'dismiss-notice') {
      localNotice = '';
      liveRegion.clear();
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
        if (matchMedia('(max-width: 700px)').matches) {
          shell
            .querySelector<HTMLElement>('.mos-letter-heading h2')
            ?.focus({ preventScroll: true });
        }
      }
      return;
    }
    if (d.channel) {
      selectedChannel = d.channel;
      showDetail = true;
      render();
      if (matchMedia('(max-width: 700px)').matches) {
        shell.querySelector<HTMLElement>('.mos-chat-header h2')?.focus({ preventScroll: true });
      }
      const feed = shell.querySelector('.mos-chat-feed');
      if (feed) feed.scrollTop = feed.scrollHeight;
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
    if (d.officeAction === 'reply' || d.officeAction === 'case') {
      perform({ type: d.officeAction, id: d.id!, choice: d.choice! });
    }
  }
  function handleKey(event: KeyboardEvent): void {
    if (
      (event.target as Element).matches('input,select,textarea') &&
      !['Escape', 'Tab'].includes(event.key)
    ) {
      event.stopPropagation();
    }
  }
  shell.addEventListener('click', handleClick);
  shell.addEventListener('keydown', handleKey);
  render();
  return () => {
    if (disposed) return;
    disposed = true;
    liveRegion.destroy();
    shell.removeEventListener('click', handleClick);
    shell.removeEventListener('keydown', handleKey);
    container.classList.remove('mos-host');
    shell.remove();
  };
}
