import type { OfficePolicy } from './office-contract';
import type { CandidateId, EndorserId, PoliticsVerdict } from './politics-contract';

export interface HeardClue {
  id: string;
  definition: number;
  cycle: number;
  day: number;
  title: string;
  body: string;
  choice: string;
  consequence: string;
}
export interface CampaignEndorsement {
  requested: boolean;
  pledged: CandidateId | null;
}
export interface PoliticsCycle {
  id: number;
  startDay: number;
  endDay: number;
  status: 'open' | 'resolved';
  applied: boolean;
  platform: OfficePolicy;
  preparation: number;
  preparationDays: number[];
  baselineCompleted: number;
  evidence: number;
  influence: { maya: number; theo: number };
  endorsements: Record<EndorserId, CampaignEndorsement>;
}
export interface PoliticsData {
  version: 3;
  director: CandidateId | null;
  directorPolicy: OfficePolicy;
  cycle: PoliticsCycle;
  clues: HeardClue[];
  history: PoliticsVerdict[];
}
const rec = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown, f: number, min = 0, max = 10000) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : f;
const int = (v: unknown, f: number, min = 0, max = 10000) => Math.floor(num(v, f, min, max));
const text = (v: unknown, f = '', max = 1800) =>
  typeof v === 'string'
    ? Array.from(v, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
        .join('')
        .slice(0, max)
    : f;
const one = <T extends string>(v: unknown, allow: readonly T[], f: T): T =>
  allow.includes(v as T) ? (v as T) : f;
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(-max) : []);
const candidates = ['player', 'maya', 'theo'] as const;
const policies = ['craft', 'balanced', 'growth'] as const;
const endorsers = ['jules', 'leon', 'boss'] as const;

export function freshPoliticsCycle(id: number, startDay: number, completed: number): PoliticsCycle {
  return {
    id,
    startDay,
    endDay: startDay + 4,
    status: 'open',
    applied: false,
    platform: 'balanced',
    preparation: 0,
    preparationDays: [],
    baselineCompleted: completed,
    evidence: 0,
    influence: { maya: 0, theo: 0 },
    endorsements: {
      jules: { requested: false, pledged: null },
      leon: { requested: false, pledged: null },
      boss: { requested: false, pledged: null },
    },
  };
}

/** Independent bounded migration: existing careers remain in the base simulation. */
export function sanitizePolitics(
  value: unknown,
  day: number,
  phase = 'office',
  minute = 540,
  completed = 0,
): PoliticsData {
  const raw = rec(value),
    valid = raw.version === 3,
    d = valid ? raw : {},
    c = rec(d.cycle);
  // A late or off-duty old save starts its first full contest on the next shift.
  const firstDay = phase === 'office' && minute <= 600 ? day : Math.min(10000, day + 1);
  const startDay = int(c.startDay, firstDay, 1, Math.min(10000, day + 1));
  const cycle = freshPoliticsCycle(
    int(c.id, 1, 1, 10000),
    startDay,
    int(c.baselineCompleted, completed, 0, Math.max(0, completed)),
  );
  cycle.status = one(c.status, ['open', 'resolved'], 'open');
  cycle.applied = c.applied === true;
  cycle.platform = one(c.platform, policies, 'balanced');
  cycle.preparationDays = [
    ...new Set(
      arr(c.preparationDays, 3).filter(
        (v): v is number =>
          typeof v === 'number' &&
          Number.isInteger(v) &&
          v >= startDay &&
          v <= Math.min(day, cycle.endDay),
      ),
    ),
  ];
  cycle.preparation = Math.min(
    int(c.preparation, cycle.preparationDays.length, 0, 3),
    cycle.preparationDays.length,
  );
  cycle.evidence = num(c.evidence, 0, 0, 18);
  const influence = rec(c.influence);
  cycle.influence = {
    maya: num(influence.maya, 0, -20, 20),
    theo: num(influence.theo, 0, -20, 20),
  };
  const e = rec(c.endorsements);
  for (const id of endorsers) {
    const v = rec(e[id]);
    cycle.endorsements[id] = {
      requested: v.requested === true,
      pledged: candidates.includes(v.pledged as CandidateId) ? (v.pledged as CandidateId) : null,
    };
  }
  const history: PoliticsVerdict[] = arr(d.history, 12)
    .map(rec)
    .filter(
      (v) =>
        typeof v.id === 'string' &&
        /^contest-\d+$/.test(v.id) &&
        candidates.includes(v.winner as CandidateId) &&
        typeof v.day === 'number' &&
        v.day <= day,
    )
    .map((v) => ({
      id: text(v.id, '', 50),
      day: int(v.day, day, 1, day),
      winner: v.winner as CandidateId,
      winnerName: text(v.winnerName, 'Colleague', 28),
      headline: text(v.headline, 'Director appointed', 120),
      body: text(v.body, '', 2000),
      scores: arr(v.scores, 3)
        .map(rec)
        .filter((s) => candidates.includes(s.id as CandidateId))
        .map((s) => ({
          id: s.id as CandidateId,
          name: text(s.name, 'Candidate', 28),
          score: num(s.score, 0, -100, 200),
          breakdown: arr(s.breakdown, 8)
            .map(rec)
            .map((b) => ({
              label: text(b.label, 'Evidence', 90),
              points: num(b.points, 0, -100, 100),
            })),
        })),
      endorsements: arr(v.endorsements, 3)
        .map(rec)
        .filter((e) => candidates.includes(e.candidate as CandidateId))
        .map((e) => ({
          name: text(e.name, 'Colleague', 28),
          candidate: e.candidate as CandidateId,
          changed: e.changed === true,
        })),
      effects: arr(v.effects, 6).map((t) => text(t, '', 500)),
    }))
    .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i);
  // A recorded verdict cannot be replayed by an inconsistent status field.
  if (history.some((v) => v.id === `contest-${cycle.id}`)) cycle.status = 'resolved';
  else if (cycle.status === 'resolved') cycle.status = 'open';
  const last = history.at(-1);
  const director = last?.winner ?? null;
  return {
    version: 3,
    director,
    directorPolicy: director
      ? one(
          d.directorPolicy,
          policies,
          director === 'maya' ? 'craft' : director === 'theo' ? 'growth' : 'balanced',
        )
      : 'balanced',
    cycle,
    history,
    clues: arr(d.clues, 30)
      .map(rec)
      .filter(
        (v) =>
          typeof v.id === 'string' &&
          /^contest-\d+-d\d+-[01]$/.test(v.id) &&
          Number.isInteger(v.definition) &&
          Number(v.definition) >= 0 &&
          Number(v.definition) < 8 &&
          typeof v.day === 'number' &&
          v.day <= day,
      )
      .map((v) => ({
        id: text(v.id, '', 70),
        definition: int(v.definition, 0, 0, 7),
        cycle: int(v.cycle, cycle.id, 1, cycle.id),
        day: int(v.day, day, 1, day),
        title: text(v.title, 'Overheard', 120),
        body: text(v.body, '', 2500),
        choice: text(v.choice, '', 50),
        consequence: text(v.consequence, '', 1500),
      }))
      .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i)
      .filter((v, _i, a) => a.filter((x) => x.day === v.day).indexOf(v) < 2),
  };
}
