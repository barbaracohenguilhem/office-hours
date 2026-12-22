import type { Simulation, ActionResult } from './simulation.ts';
import {
  PersonalLife,
  VALUES,
  PROJECTS,
  NPC_LIVES,
  PEOPLE,
  LIFE_ACTIONS,
  type Person,
  type Value,
  type Pursuit,
  type PersonalAction,
} from './personal-life.ts';
import { AfterHours, VENUE_NAMES, type EveningAction } from './after-hours.ts';
import type { AmbitionId, EveningVenue } from './after-hours-state.ts';
import { CAST, STORIES } from './shared-moments.ts';
import type { OfficeLife } from './office-life.ts';
import type { OfficePressure } from './office-pressure.ts';
import type { OfficePolitics } from './office-politics.ts';

export type LifeBookTab = 'tonight' | 'projects' | 'people' | 'story';
export type JournalCategory = 'all' | 'personal' | 'people' | 'work';
export type HomeRoutineId = 'cook' | 'exercise' | 'read';

export interface AggregatedJournalEntry {
  id: string;
  day: number;
  title: string;
  body: string;
  category: Exclude<JournalCategory, 'all'>;
  sourceLabel: string;
}

export interface UnifiedKeepsake {
  id: string;
  kind: 'windowsill' | 'memento';
  title: string;
  subtitle: string;
  detail: string;
  day?: number;
  person?: Person;
  used?: boolean;
}

export interface WorldKeepsakeSync {
  windowsill: Person[];
  mementos: string[];
}

export interface HomeRoutineView {
  id: HomeRoutineId;
  title: string;
  detail: string;
  meta: string;
  done: boolean;
  disabled: boolean;
  reason: string;
}

export interface RitualView {
  id: keyof typeof LIFE_ACTIONS;
  title: string;
  detail: string;
  minutes: number;
  done: boolean;
  reason: string;
}

export interface UnifiedPersonCard {
  id: Person;
  name: string;
  color: string;
  trust: number;
  relation: number;
  /** Single unified chapter count (0..3) across turning points and evening chapters. */
  chapterProgress: number;
  totalChapters: 3;
  statusLabel: string;
  personalChapter: number;
  eveningChapters: number;
  supportCount: number;
  turningPointTitle: string;
  turningPointSetup: string;
  supportReason: string;
  nextEveningTitle: string;
  nextEveningVenue: EveningVenue | null;
  nextEveningVenueName: string;
  inviteReason: string;
  sharedMemories: Array<{ day: number; title: string; body: string }>;
}

export interface LifeBookSources {
  sim: Simulation;
  personal: PersonalLife;
  evenings: AfterHours;
  life: OfficeLife;
  pressure: OfficePressure;
  politics: OfficePolitics;
}

const PERSON_NAMES: Record<Person, string> = {
  maya: 'Maya',
  theo: 'Theo',
  jules: 'Jules',
  leon: 'Leon',
};

const normalizeKey = (day: number, title: string, body: string): string =>
  `${day}|${title.trim().toLowerCase()}|${body.trim().toLowerCase().slice(0, 120)}`;

const formatTime = (minute: number): string => {
  const h = Math.floor(minute / 60);
  const m = Math.floor(minute % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Read/write adapter over GameState.personalLife, GameState.afterHours, diary,
 * and office records. All mutations write back to existing version: 1 fields.
 */
export class LifeBookAdapter {
  private readonly sources: LifeBookSources;

  constructor(sources: LifeBookSources) {
    this.sources = sources;
  }

  sync(): void {
    this.sources.personal.sync();
    this.sources.evenings.sync();
  }

  getWorldKeepsakeSync(): WorldKeepsakeSync {
    this.sync();
    const windowsill = CAST.filter((person) => !!this.sources.personal.data.moments.shelf[person]);
    const mementos = [...this.sources.evenings.getSnapshot().mementos];
    return { windowsill, mementos };
  }

  getKeepsakes(): UnifiedKeepsake[] {
    this.sync();
    const items: UnifiedKeepsake[] = [];
    const seen = new Set<string>();
    const shelf = this.sources.personal.data.moments.shelf;

    for (const person of CAST) {
      const entry = shelf[person];
      if (!entry) continue;
      const story = STORIES[person];
      const id = `windowsill-${person}`;
      seen.add(id);
      items.push({
        id,
        kind: 'windowsill',
        title: story.item,
        subtitle: `Windowsill · From ${story.name} · Day ${entry.day}`,
        detail: story.stillLife,
        day: entry.day,
        person,
        used: entry.used > 0,
      });
    }

    const evening = this.sources.evenings.getSnapshot();
    for (const rawId of evening.mementos) {
      const id = `memento-${rawId}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const [prefix, key] = rawId.split('-');
      if (prefix === 'friend' && PEOPLE.includes(key as Person)) {
        const name = PERSON_NAMES[key as Person];
        items.push({
          id,
          kind: 'memento',
          title: `${name}’s keepsake`,
          subtitle: 'Apartment wall · Shared story',
          detail: `All three evening chapters with ${name} are part of your shared history.`,
        });
      } else if (prefix === 'personal' && Object.hasOwn(PROJECTS, key)) {
        const proj = PROJECTS[key as Pursuit];
        items.push({
          id,
          kind: 'memento',
          title: proj.name,
          subtitle: 'Apartment · Made by you',
          detail: proj.description,
        });
      } else {
        const ambition = evening.ambitions[prefix as AmbitionId];
        const milestone = ambition?.milestones[Number(key)];
        items.push({
          id,
          kind: 'memento',
          title: milestone?.title || 'A personal milestone',
          subtitle: ambition ? `Apartment wall · ${ambition.title}` : 'Apartment wall · Milestone',
          detail: milestone?.description || 'Earned through the life you built outside work.',
        });
      }
    }

    return items;
  }

  getJournal(filter: JournalCategory = 'all'): AggregatedJournalEntry[] {
    this.sync();
    const { sim, personal, evenings, life, pressure, politics } = this.sources;
    const entries: AggregatedJournalEntry[] = [];
    const seenIds = new Set<string>();
    const seenSignatures = new Set<string>();

    const push = (
      uniqueKey: string,
      day: number,
      title: string,
      body: string,
      category: Exclude<JournalCategory, 'all'>,
      sourceLabel: string,
    ) => {
      if (!title.trim() && !body.trim()) return;
      const sig = normalizeKey(day, title, body);
      if (seenIds.has(uniqueKey) || seenSignatures.has(sig)) return;
      seenIds.add(uniqueKey);
      seenSignatures.add(sig);
      entries.push({ id: uniqueKey, day, title, body, category, sourceLabel });
    };

    // 1. Evening diary (sim.state.diary)
    for (const page of sim.state.diary || []) {
      const body = [page.accomplishment, page.connection, page.tomorrow].filter(Boolean).join(' ');
      push(`diary-${page.day}`, page.day, `Day ${page.day} · Evening diary`, body, 'personal', 'Evening diary');
    }

    // 2. Life journal (personal.data.memories)
    for (const mem of personal.data.memories) {
      const category = mem.kind === 'person' ? 'people' : 'personal';
      push(`personal-${mem.id}`, mem.day, mem.title, mem.body, category, 'Life journal');
    }

    // 3. Memories (afterHours.memories)
    const evening = evenings.getSnapshot();
    for (const mem of evening.memories) {
      const isPeople =
        mem.id.startsWith('evening-') ||
        mem.id.startsWith('followup-') ||
        mem.id.startsWith('friend-') ||
        PEOPLE.some((p) => mem.title.includes(PERSON_NAMES[p]) || mem.body.includes(PERSON_NAMES[p]));
      push(`evening-${mem.id}`, mem.day, mem.title, mem.body, isPeople ? 'people' : 'personal', 'Evening memories');
    }

    // 4. Meridian OS Journal (life.getSnapshot().journal)
    const officeSnap = life.getSnapshot();
    for (const item of officeSnap.journal) {
      push(`office-${item.id}`, item.day, item.title, item.body, 'work', 'Meridian OS');
    }

    // 5. Projects record (pressure.getSnapshot().history & journal)
    const pressureSnap = pressure.getSnapshot();
    for (const item of pressureSnap.history) {
      const statusLabel = item.status === 'delivered' ? 'Delivered' : 'Missed deadline';
      const detail = `${item.outcome} (${statusLabel} · Quality ${Math.round(item.quality * 100)}%)`;
      push(`project-history-${item.id}`, item.day, item.title, detail, 'work', 'Projects');
    }
    for (const item of pressureSnap.journal) {
      push(`project-journal-${item.id}`, item.day, item.title, item.body, 'work', 'Projects');
    }

    // 6. Director selection record (politics.getSnapshot().result, history, resolved clues)
    const politicsSnap = politics.getSnapshot();
    const verdicts = [
      ...(politicsSnap.result ? [politicsSnap.result] : []),
      ...politicsSnap.history,
    ];
    for (const report of verdicts) {
      push(
        `politics-verdict-${report.id}`,
        report.day,
        report.headline,
        `${report.body} Appointed: ${report.winnerName}.`,
        'work',
        'Director selection',
      );
    }
    for (const clue of politicsSnap.clues) {
      if (!clue.resolved && !clue.consequence) continue;
      const body = clue.consequence || clue.body;
      push(`politics-clue-${clue.id}`, clue.heardDay, clue.title, body, 'work', 'Director selection');
    }

    // Sort newest day first, preserving recent additions within the same day.
    const sorted = entries
      .map((entry, idx) => ({ entry, idx }))
      .sort((a, b) => (b.entry.day !== a.entry.day ? b.entry.day - a.entry.day : b.idx - a.idx))
      .map((x) => x.entry);

    if (filter === 'all') return sorted;
    return sorted.filter((entry) => entry.category === filter);
  }

  getPeople(): UnifiedPersonCard[] {
    this.sync();
    const { personal, evenings } = this.sources;
    const d = personal.data;
    const evening = evenings.getSnapshot();

    return PEOPLE.map((id) => {
      const pState = d.people[id];
      const def = NPC_LIVES[id];
      const ePerson = evening.people.find((p) => p.id === id)!;
      const chapter = def.chapters[Math.min(2, pState.chapter)];
      const unifiedChapter = Math.max(pState.chapter, ePerson.chapters);
      const bothComplete = pState.chapter >= 3 && ePerson.chapters >= 3;

      const supportReason =
        pState.chapter >= 3
          ? 'Turning points shared.'
          : d.actions.includes(`support-${id}`)
            ? 'You were already there tonight.'
            : personal.reason(30);

      const seenMem = new Set<string>();
      const sharedMemories: Array<{ day: number; title: string; body: string }> = [];
      for (const m of d.memories) {
        if (m.kind === 'person' && (m.title.includes(def.name) || m.body.includes(def.name))) {
          const k = normalizeKey(m.day, m.title, m.body);
          if (!seenMem.has(k)) {
            seenMem.add(k);
            sharedMemories.push({ day: m.day, title: m.title, body: m.body });
          }
        }
      }
      for (const m of evening.memories) {
        if (m.title.includes(def.name) || m.body.includes(def.name)) {
          const k = normalizeKey(m.day, m.title, m.body);
          if (!seenMem.has(k)) {
            seenMem.add(k);
            sharedMemories.push({ day: m.day, title: m.title, body: m.body });
          }
        }
      }
      sharedMemories.sort((a, b) => b.day - a.day);

      return {
        id,
        name: def.name,
        color: ePerson.color,
        trust: ePerson.trust,
        relation: ePerson.relation,
        chapterProgress: unifiedChapter,
        totalChapters: 3,
        statusLabel: bothComplete
          ? 'Story shared'
          : unifiedChapter >= 3
            ? '3 / 3 chapters · Continuing'
            : `Chapter ${unifiedChapter + 1} of 3`,
        personalChapter: pState.chapter,
        eveningChapters: ePerson.chapters,
        supportCount: pState.support,
        turningPointTitle: pState.chapter >= 3 ? 'Still their own person' : chapter.title,
        turningPointSetup:
          pState.chapter >= 3
            ? `${def.name} has moved through these turning points. Their friendship and evening plans continue.`
            : chapter.setup,
        supportReason,
        nextEveningTitle: ePerson.next ? ePerson.next.title : 'You know the person behind the job.',
        nextEveningVenue: ePerson.next ? ePerson.next.venue : null,
        nextEveningVenueName: ePerson.next ? VENUE_NAMES[ePerson.next.venue] : '',
        inviteReason: ePerson.reason,
        sharedMemories: sharedMemories.slice(0, 6),
      };
    });
  }

  getSnapshot(venue?: EveningVenue) {
    this.sync();
    const { sim, personal, evenings, life, pressure } = this.sources;
    const s = sim.state;
    const pd = personal.data;
    const evening = evenings.getSnapshot();
    const pressureSnap = pressure.getSnapshot();
    const officeSnap = life.getSnapshot();
    const isHome = s.phase === 'home';
    const cookCost = s.inventory.includes('kitchen') ? 5 : 12;

    const homeRoutines: HomeRoutineView[] = [
      {
        id: 'cook',
        title: 'Cook something good',
        detail: 'A warm meal restores fullness.',
        meta: `45 min · $${cookCost}`,
        done: s.dailyStats.homeActivities.includes('cook'),
        disabled: !isHome || s.dailyStats.homeActivities.includes('cook') || s.money < cookCost || s.minute + 45 > 1440,
        reason: !isHome
          ? 'Available after your shift.'
          : s.dailyStats.homeActivities.includes('cook')
            ? 'Enjoyed this evening.'
            : s.money < cookCost
              ? `Needs $${cookCost}.`
              : s.minute + 45 > 1440
                ? 'Not enough evening left.'
                : '',
      },
      {
        id: 'read',
        title: 'Read a few pages',
        detail: 'A quiet way to grow your skills.',
        meta: '60 min · +12 XP',
        done: s.dailyStats.homeActivities.includes('read'),
        disabled: !isHome || s.dailyStats.homeActivities.includes('read') || s.minute + 60 > 1440,
        reason: !isHome
          ? 'Available after your shift.'
          : s.dailyStats.homeActivities.includes('read')
            ? 'Enjoyed this evening.'
            : s.minute + 60 > 1440
              ? 'Not enough evening left.'
              : '',
      },
      {
        id: 'exercise',
        title: 'Move your body',
        detail: 'Trade some energy for a clearer head.',
        meta: `${sim.getActionCost('exercise')} min`,
        done: s.dailyStats.homeActivities.includes('exercise'),
        disabled: !isHome || s.dailyStats.homeActivities.includes('exercise') || s.minute + sim.getActionCost('exercise') > 1440,
        reason: !isHome
          ? 'Available after your shift.'
          : s.dailyStats.homeActivities.includes('exercise')
            ? 'Enjoyed this evening.'
            : s.minute + sim.getActionCost('exercise') > 1440
              ? 'Not enough evening left.'
              : '',
      },
    ];

    const rituals: RitualView[] = (Object.entries(LIFE_ACTIONS) as Array<[keyof typeof LIFE_ACTIONS, (typeof LIFE_ACTIONS)[keyof typeof LIFE_ACTIONS]]>)
      .filter(([id]) => id !== 'pet' || pd.home.pet)
      .map(([id, a]) => {
        const done = pd.actions.includes(id);
        return {
          id,
          title: id === 'pet' ? 'Spend time with Miso' : a.title,
          detail: a.detail,
          minutes: a.minutes,
          done,
          reason: done ? 'Enjoyed tonight.' : personal.reason(a.minutes),
        };
      });

    const rhythms = Object.entries(pd.habits)
      .filter(([, h]) => h.total > 0)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 4)
      .map(([id, h]) => ({
        id,
        label:
          id === 'project'
            ? 'Making something'
            : id === 'support'
              ? 'Showing up for people'
              : id === 'care'
                ? 'Caring for home'
                : id,
        total: h.total,
        streak: h.streak,
      }));

    const personalProjects = (Object.entries(PROJECTS) as Array<[Pursuit, (typeof PROJECTS)[Pursuit]]>).map(
      ([id, def]) => {
        const state = pd.projects.find((p) => p.id === id) || null;
        return {
          id,
          name: def.name,
          description: def.description,
          stages: def.stages,
          directions: def.directions,
          outcomes: def.outcomes,
          person: def.person,
          personName: NPC_LIVES[def.person].name,
          state,
          practicedTonight: pd.actions.includes(`project-${id}`),
          practiceReason: !state
            ? ''
            : !state.direction
              ? 'Choose a direction first.'
              : pd.actions.includes(`project-${id}`)
                ? 'Let the next idea come tomorrow.'
                : personal.reason(40),
          shareReason: personal.reason(30),
        };
      },
    );

    const eveningWorkNote = officeSnap.journal.find((j) => j.id === `d${s.day}-evening-work`)?.body || '';

    return {
      day: s.day,
      phase: s.phase,
      minute: s.minute,
      time: formatTime(s.minute),
      area: evening.area,
      venue: venue || null,
      weather: pd.weather,
      mood: personal.mood,
      money: s.money,
      tonight: {
        home: {
          tidy: Math.round(pd.home.tidy),
          plant: Math.round(pd.home.plant),
          pet: pd.home.pet,
          petBond: Math.round(pd.home.petBond),
          adoptReason: personal.reason(30, 20),
        },
        homeRoutines,
        rituals,
        sleepPreview: personal.sleepPreview,
        lastSleep: pd.sleep,
        fatigue: pressureSnap.active ? Math.round(pressureSnap.fatigue) : null,
        recoveryNote: pressureSnap.active ? pressureSnap.recovery : '',
        eveningWorkNote,
        appointment: evening.appointment,
        activities: evening.activities,
      },
      projects: {
        needs: [
          { id: 'novelty', title: 'New experiences', detail: 'A walk, a new detail, an experiment.', value: Math.round(pd.needs.novelty) },
          { id: 'belonging', title: 'Feeling connected', detail: 'People who know you beyond work.', value: Math.round(pd.needs.belonging) },
          { id: 'purpose', title: 'Something of your own', detail: 'Progress that does not belong to an employer.', value: Math.round(pd.needs.purpose) },
          { id: 'comfort', title: 'Feeling at home', detail: 'Small rituals and a place to land.', value: Math.round(pd.needs.comfort) },
        ],
        value: pd.value,
        values: Object.entries(VALUES).map(([id, v]) => ({ id: id as Value, name: v.name, detail: v.detail })),
        rhythms,
        personalProjects,
        ambition: evening.ambition,
        ambitions: evening.ambitions,
        fulfillment: evening.fulfillment,
        practice: evening.practice,
        kept: evening.kept,
        milestones: evening.milestones,
        reserve: evening.reserve,
        money: evening.money,
      },
      people: {
        unreadCount: pd.messages.filter((m) => !m.answered).length,
        messages: [...pd.messages].reverse().slice(0, 8),
        messageNowReason: personal.reason(20),
        pending: [...pd.pending],
        cast: this.getPeople(),
      },
      story: {
        keepsakes: this.getKeepsakes(),
        journal: this.getJournal('all'),
      },
    };
  }

  performHomeRoutine(id: HomeRoutineId): ActionResult {
    const r = this.sources.sim.act(id);
    this.sync();
    return r;
  }

  performPersonal(action: PersonalAction): ActionResult {
    const r = this.sources.personal.act(action);
    this.sync();
    return r;
  }

  performEvening(action: EveningAction): ActionResult {
    const r = this.sources.evenings.act(action);
    this.sync();
    return r;
  }
}
