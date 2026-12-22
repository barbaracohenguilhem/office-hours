import { firstDayActive } from './first-day.ts';
import { freshPoliticsCycle } from './politics-state.ts';
import type { GameState } from './simulation.ts';

export const FEATURES = ['equipment', 'ambitions', 'contracts', 'elections'] as const;
export type Feature = (typeof FEATURES)[number];
export interface Discovery {
  unlocked: Feature[];
  deferred: Partial<Record<Feature, number>>;
}
export function restoreDiscovery(value: unknown, day: number): Discovery | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('unlocked' in value) ||
    !Array.isArray(value.unlocked)
  )
    return;
  const entries = value.unlocked;
  const unlocked = FEATURES.filter((id) => entries.includes(id));
  const deferred: Discovery['deferred'] = {};
  const raw =
    'deferred' in value && value.deferred && typeof value.deferred === 'object'
      ? value.deferred
      : {};
  for (const id of FEATURES) {
    const n = (raw as Record<string, unknown>)[id];
    if (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= day) deferred[id] = n;
  }
  return { unlocked, deferred };
}
/** No discovery state means a legacy story: never hide an existing commitment. */
export function featureKnown(s: Pick<GameState, 'discovery'>, id: Feature): boolean {
  return !s.discovery || s.discovery.unlocked.includes(id);
}
export function discoveryReady(s: GameState, id: Feature): boolean {
  if (featureKnown(s, id) || firstDayActive(s.firstDay)) return false;
  if (id === 'ambitions') return s.phase === 'home';
  if (s.phase !== 'office') return false;
  if (id === 'equipment')
    return s.day > 1 || s.minute >= 600 || s.tasks.filter((t) => t.done).length >= 2;
  return s.day >= (id === 'contracts' ? 2 : 3);
}
export function nextDiscovery(s: GameState): Feature | undefined {
  // An accepted repair keeps its visible objective and countdown.
  if (s.phase === 'office' && s.floor?.active) return;
  return FEATURES.find((id) => discoveryReady(s, id) && s.discovery?.deferred[id] !== s.day);
}
export function deferDiscovery(s: GameState, id: Feature): void {
  if (s.discovery && !featureKnown(s, id)) s.discovery.deferred[id] = s.day;
}
/** Activation happens once, before any simulation sync can create a deadline. */
export function introduceFeature(s: GameState, id: Feature): boolean {
  if (!discoveryReady(s, id) || !s.discovery) return false;
  s.discovery.unlocked.push(id);
  delete s.discovery.deferred[id];
  if (id === 'elections' && s.politics) {
    const start = s.minute <= 600 ? s.day : Math.min(10000, s.day + 1);
    s.politics.cycle = freshPoliticsCycle(s.politics.cycle.id, start, s.completed);
  }
  if (id === 'contracts' && s.pressure) {
    const start = s.minute <= 600 ? s.day : Math.min(10000, s.day + 1);
    s.pressure.startsDay = start;
    s.pressure.nextOfferDay = start;
    s.pressure.observedTaskIds = s.tasks.filter((t) => t.done).map((t) => t.id);
  }
  return true;
}
export const DISCOVERY_STORIES: Record<
  Feature,
  {
    speaker: string;
    title: string;
    invitation: string;
    scene: string;
    reply: string;
    action: string;
    wait: string;
  }
> = {
  equipment: {
    speaker: 'Jules',
    title: 'It always picks a Monday.',
    invitation: 'Jules is looking at a crooked printout.',
    scene:
      'Jules catches a page before it reaches the floor. “It’s feeding the same sheet twice. I know where the spare cartridge is, but I could use another pair of hands.” They straighten the stack, not quite giving up on it. “Want me to show you? Nothing is waiting on you until you say yes.”',
    reply:
      '“We’ll start with a fresh repair window. I’ll mark the supplies when the job comes in. If you get stuck, the Office board keeps the steps together.”',
    action: 'Ask Jules to show me',
    wait: 'After another task or a little time at your desk, Jules may need a hand.',
  },
  ambitions: {
    speaker: 'A thought at home',
    title: 'Something without a job title.',
    invitation: 'The windowsill has room for something of your own.',
    scene:
      'You put your bag down. The apartment is quiet in a way the office never is. There is a blank page by the window, and a pot that could hold something green. For once, the small details can belong to you. Nobody has asked you to make anything tonight. What would you choose for yourself?',
    reply:
      'An observation, a few seeds, a call home. None of it needs to become an achievement tonight. Your life notebook will keep a place for it, whenever you want to return.',
    action: 'Keep a little room for myself',
    wait: 'Let the first evening arrive. There is a life waiting outside the office.',
  },
  contracts: {
    speaker: 'Morgan',
    title: 'Before we promise anything.',
    invitation: 'Morgan brings a thin folder, not a task list.',
    scene:
      'Morgan sets a client folder beside your keyboard. “Daily work is one thing. A promise to someone outside this room is another.” The folder stays closed. “We’ll look at the scope, the time and who can actually help. You don’t have to take this on before you understand what it asks.”',
    reply:
      '“If it’s still early, we can begin today. Otherwise the first brief starts next shift. Its full deadline begins with it—not with the day I left this folder here. Projects keeps the agreement visible.”',
    action: 'Look through the brief with Morgan',
    wait: 'From your second day, Morgan will make time to talk through a client brief.',
  },
  elections: {
    speaker: 'Theo',
    title: 'Who notices the quiet work?',
    invitation: 'Theo lingers by the coffee bar.',
    scene:
      '“Maya stayed late packaging somebody else’s handover again,” Theo says. “The board is choosing a studio director. I keep thinking the person in that chair should notice things like that.” He looks over at the desks. “They’ll hear from us, too. You could put your name forward. Or just pay attention to what people need.”',
    reply:
      'The selection gets a full five-working-day window: today if it is still early, otherwise from the next shift. Listening, useful work and the promises you keep all count. Applying is optional; the Director selection notebook holds the details.',
    action: 'Ask Theo how the selection works',
    wait: 'Once you’ve had a couple of days with the team, Theo has something on his mind.',
  },
};
