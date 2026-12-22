import { COWORKERS, type GameState } from './simulation.ts';
import { CASE_DEFINITIONS } from './office-cases.ts';
import { STORIES } from './shared-moments.ts';
import type { Person } from './personal-life.ts';

export type VoiceTone = 'warm' | 'guarded' | 'strained' | 'steady';

export interface OfficeColleagueVoice {
  npcId: string;
  name: string;
  greeting: string;
  reason: string;
  tone: VoiceTone;
  keepsakeNote?: string;
  promiseNote?: string;
}

export interface OfficeMoodBadge {
  label: string;
  tone: VoiceTone;
}

export interface OfficeEmptyDeskStory {
  npcId: string;
  name: string;
  role: string;
  isAway: boolean;
  title: string;
  headline: string;
  story: string;
  detail: string;
  deskCue: 'tense' | 'warm' | 'busy' | 'steady';
}

export interface OfficeClientVoice {
  speaker: string;
  quote: string;
  reason: string;
  tone: VoiceTone;
}

export interface OfficeTeamPulse {
  moraleNote: string;
  confidenceNote: string;
}

const NAMES: Record<string, string> = {
  maya: 'Maya',
  theo: 'Theo',
  jules: 'Jules',
  leon: 'Leon',
  morgan: 'Morgan',
  boss: 'Morgan',
};

const ROLES: Record<string, string> = {
  maya: 'Design lead',
  theo: 'Data analyst',
  jules: 'Office manager',
  leon: 'Account manager',
  morgan: 'Department Manager',
  boss: 'Department Manager',
};

function normalizeNpcId(id: string): string {
  return id === 'boss' ? 'morgan' : id.toLowerCase();
}

function relationId(id: string): string {
  return id === 'morgan' ? 'boss' : id.toLowerCase();
}

function asPerson(id: string): Person | null {
  return id === 'maya' || id === 'theo' || id === 'jules' || id === 'leon' ? id : null;
}

export function officeMoodBadge(voice: OfficeColleagueVoice, rawMood: string): OfficeMoodBadge {
  if (voice.tone === 'strained') {
    const label = /frustrated|overloaded/i.test(rawMood) ? rawMood : 'Strained';
    return { label, tone: 'strained' };
  }
  if (voice.tone === 'guarded') {
    const label = /competitive|overloaded|frustrated/i.test(rawMood) ? rawMood : 'Guarded';
    return { label, tone: 'guarded' };
  }
  if (voice.tone === 'warm') {
    const label = /encouraged/i.test(rawMood) ? rawMood : 'Warm';
    return { label, tone: 'warm' };
  }
  return { label: /preoccupied/i.test(rawMood) ? 'Steady' : rawMood, tone: 'steady' };
}

export interface ContextualCoffeeInvitation {
  eyebrow: string;
  quote: string;
  tone: VoiceTone;
  reason?: string;
}

export function contextualCoffeeInvitation(
  state: GameState,
  rawId: string,
  baseInvite: string,
): ContextualCoffeeInvitation {
  const voice = officeColleagueGreeting(state, rawId);
  const name = voice.name;
  const upper = name.toUpperCase();
  if (voice.tone === 'strained') {
    const quotes: Record<string, string> = {
      maya: 'Can we take five minutes by the coffee bar? I’d rather talk through what happened than leave it unspoken.',
      theo: 'I’m heading to the coffee bar in a minute. If you want to clear the air properly, meet me there.',
      jules: 'Let’s step away for five minutes and talk honestly—I’d rather not let this week sit between us.',
      leon: 'Five minutes by the coffee bar before the next call? I want us back on the same page.',
    };
    return {
      eyebrow: `A QUIET CHECK-IN FROM ${upper}`,
      quote: quotes[voice.npcId] ?? 'Can we take five minutes to talk through how this week landed?',
      tone: 'strained',
      reason: voice.reason,
    };
  }
  if (voice.tone === 'guarded') {
    const quotes: Record<string, string> = {
      maya: 'Long week in here. Want to step away for a quiet cup for a few minutes?',
      theo: 'It’s been loud on the floor. Taking a short breather by the coffee bar if you want to join.',
      jules: 'Everyone’s carrying a lot today. Want five quiet minutes away from the screens?',
      leon: 'Could use a calm five minutes before the next client thread. Join me for coffee?',
    };
    return {
      eyebrow: `A MINUTE WITH ${upper}`,
      quote: quotes[voice.npcId] ?? baseInvite,
      tone: 'guarded',
      reason: voice.reason,
    };
  }
  const person = asPerson(voice.npcId);
  const entry = person ? state.personalLife?.moments?.shelf?.[person] : undefined;
  if (voice.tone === 'warm' && entry && entry.used > 0) {
    const usedQuotes: Record<string, string> = {
      maya: 'I poured two again—still laughing about that spoon drawing you sent back. Coffee?',
      theo: 'Still thinking about that soup photo in the crooked bowl. Saved you a cup?',
      jules: 'Got a story about the station you found on the pocket radio. Five minutes for coffee?',
      leon: 'Still humming that line from the demo tape. Come grab a cup with me?',
    };
    return {
      eyebrow: `A WORD FROM ${upper}`,
      quote: usedQuotes[voice.npcId] ?? baseInvite,
      tone: 'warm',
    };
  }
  return {
    eyebrow: `A WORD FROM ${upper}`,
    quote: baseInvite,
    tone: voice.tone,
  };
}

function keepsakeCallback(state: GameState, npcId: string, tone: VoiceTone): string | undefined {
  const person = asPerson(npcId);
  if (!person) return undefined;
  const entry = state.personalLife?.moments?.shelf?.[person];
  if (!entry) return undefined;
  const story = STORIES[person];
  if (tone === 'strained') {
    return `${story.item} is still on your shelf from Day ${entry.day}—making this week’s distance sting a little more.`;
  }
  if (tone === 'guarded') {
    return `You still have ${story.item.toLowerCase()} from Day ${entry.day}; even on a tense day, that history isn’t gone.`;
  }
  if (entry.used > 0) {
    return `${story.name} remembers your evening with ${story.item.toLowerCase()}: “${story.fromHome}”`;
  }
  return `You still keep ${story.item.toLowerCase()} on your windowsill from Day ${entry.day}.`;
}

function keepsakeGreeting(npcId: string, tone: VoiceTone, used: boolean): string | undefined {
  if (tone === 'strained') {
    return ({
      maya: '“I still remember drawing those two mugs for you—it’s harder to keep things light after how this week went.”',
      theo: '“I keep hoping we’ll get back to easy conversations like the crooked bowl, though right now I need things in writing.”',
      jules: '“Glad you kept the pocket radio. I just need a little more honesty on the floor before we laugh about it again.”',
      leon: '“That demo tape feels like a different week right now. Let’s fix the handover before we talk music.”',
    } as Record<string, string>)[npcId];
  }
  if (tone === 'guarded') {
    return ({
      maya: '“Long week. Still glad you kept the chipped-mug drawing—reminds me there’s a person behind the calendar.”',
      theo: '“Been loud in here lately. Tell me you’re still using the crooked bowl at home, at least.”',
      jules: '“Room feels heavy today. Put the pocket radio on tonight—someone needs an easy hour.”',
      leon: '“Lots of noise on the client side today. Good to know the kitchen take is sitting somewhere quieter.”',
    } as Record<string, string>)[npcId];
  }
  if (tone === 'warm') {
    if (used) {
      return ({
        maya: '“Still smiling at that spoon drawing you sent back from home. Saved you a look at the draft before the room fills up.”',
        theo: '“My sister still brings up the soup photo in the crooked bowl. Left room in the model for your take today.”',
        jules: '“Caught the end of that night station you found on the pocket radio. Whole floor feels lighter with you around.”',
        leon: '“That line you hummed on the demo tape stayed with me all week. Good timing—let’s get this handover right.”',
      } as Record<string, string>)[npcId];
    }
    return ({
      maya: '“Hey—saved you a look at the draft before the room fills up. Still smiling about that chipped-mug drawing.”',
      theo: '“Good timing. I left room in the model for your take—and yeah, my sister still asks about that crooked bowl.”',
      jules: '“Morning! The whole floor feels lighter when you’re around. Catch anything good on the pocket radio?”',
      leon: '“Look who actually checks in. Left the kettle hiss in the demo tape, by the way—you were right about it.”',
    } as Record<string, string>)[npcId];
  }
  return ({
    maya: '“Morning. Still got that receipt with the two mugs on your shelf? I’ve got the deck open when you’re ready.”',
    theo: '“Quiet morning so far. Hope that crooked bowl is actually getting some soup in it this week.”',
    jules: '“Hey—did the pocket radio pick up anything good last night? Good to have one easy thing in the week.”',
    leon: '“All calm on the floor right now. Still playing the kitchen take when you’re off the clock?”',
  } as Record<string, string>)[npcId];
}

function promiseCallback(state: GameState, npcId: string): string | undefined {
  // 1. Check resolved office cases that directly impacted this colleague
  const cases = state.officeLife?.cases ?? [];
  for (let i = cases.length - 1; i >= 0; i--) {
    const c = cases[i];
    if (c.status !== 'resolved') continue;
    const def = CASE_DEFINITIONS[c.definition];
    const ch = def?.choices.find(item => item.id === c.choice);
    if (!ch) continue;
    const rels = [ch.impact.relation, ...(ch.impact.relations ?? [])].filter(Boolean);
    const match = rels.find(r => r && r.npc === npcId && Math.abs(r.trust ?? 0) >= 4);
    if (match) {
      return (match.trust ?? 0) > 0
        ? `Remembers you backed them on “${def.title}” (Day ${c.day}).`
        : `Still remembers how “${def.title}” landed on Day ${c.day}.`;
    }
  }
  // 2. Check pressure project promises visible across the floor
  const projects = state.pressure?.projects ?? [];
  const activeExtended = projects.find(p => p.status === 'active' && p.extended);
  if (activeExtended) {
    return `Watching whether the extension on “${activeExtended.title}” buys real breathing room.`;
  }
  const activeRecovery = projects.find(p => p.status === 'active' && p.recovery);
  if (activeRecovery) {
    return `Carrying the pressure of the recovery promise on “${activeRecovery.title}”.`;
  }
  const lastDelivered = [...(state.pressure?.history ?? [])].reverse().find(h => h.status === 'delivered');
  if (lastDelivered) {
    return `Still buoyed by keeping your word on “${lastDelivered.title}”.`;
  }
  return undefined;
}

function latestCaseOutcome(state: GameState) {
  const cases = state.officeLife?.cases ?? [];
  const c = [...cases].reverse().find(item => item.status === 'resolved' || item.status === 'missed');
  if (!c) return undefined;
  const def = CASE_DEFINITIONS[c.definition];
  return {
    record: c,
    title: def?.title ?? 'a recent studio call',
    choiceDef: def?.choices.find(ch => ch.id === c.choice),
  };
}

function recentMemoryText(state: GameState, npcId: string): string | undefined {
  const col = state.officeLife?.colleagues?.[npcId];
  if (!col?.memories?.length) return undefined;
  const latest = col.memories[col.memories.length - 1];
  return latest.body || latest.title;
}

function hasNegativeTrustChoice(state: GameState, npcId: string): boolean {
  for (const c of state.officeLife?.cases ?? []) {
    if (c.status !== 'resolved') continue;
    const def = CASE_DEFINITIONS[c.definition];
    const ch = def?.choices.find(item => item.id === c.choice);
    if (!ch) continue;
    const rels = [ch.impact.relation, ...(ch.impact.relations ?? [])].filter(Boolean);
    if (rels.some(r => r && r.npc === npcId && (r.trust ?? 0) <= -6)) return true;
  }
  return false;
}

function hasPositiveTrustChoice(state: GameState, npcId: string): boolean {
  for (const c of state.officeLife?.cases ?? []) {
    if (c.status !== 'resolved') continue;
    const def = CASE_DEFINITIONS[c.definition];
    const ch = def?.choices.find(item => item.id === c.choice);
    if (!ch) continue;
    const rels = [ch.impact.relation, ...(ch.impact.relations ?? [])].filter(Boolean);
    if (rels.some(r => r && r.npc === npcId && (r.trust ?? 0) >= 6)) return true;
  }
  return false;
}

export function officeColleagueGreeting(state: GameState, rawId: string): OfficeColleagueVoice {
  const npcId = normalizeNpcId(rawId);
  const relKey = relationId(npcId);
  const name = NAMES[npcId] ?? COWORKERS.find(c => c.id === relKey)?.name ?? 'Colleague';
  const col = state.officeLife?.colleagues?.[npcId];
  const trust = col?.trust ?? 50;
  const rivalry = col?.rivalry ?? 15;
  const mood = col?.mood ?? 65;
  const relation = state.relations?.[relKey] ?? 30;
  const morale = state.officeLife?.morale ?? 66;
  const confidence = state.officeLife?.confidence ?? 62;
  const memory = recentMemoryText(state, npcId);
  const person = asPerson(npcId);
  const keepsake = person ? state.personalLife?.moments?.shelf?.[person] : undefined;
  const promiseNote = promiseCallback(state, npcId);
  const lastCase = latestCaseOutcome(state);
  const floorMisses = state.floor?.misses ?? 0;
  const floorSuccess = state.floor?.successes ?? 0;
  const policy = state.officeLife?.policy ?? 'balanced';

  const trustBreach = hasNegativeTrustChoice(state, npcId);
  const trustBacked = hasPositiveTrustChoice(state, npcId);
  const blamedChoice = (state.officeLife?.cases ?? []).some(
    c => c.status === 'resolved' && /blame|credit|solo|override/i.test(c.choice),
  );

  const strainedMemory = !!(memory && /blame|slip|missed|cold|friction|hurt|cut|overrode|alone|unfair/i.test(memory));

  // 1. Direct trust breach or sharp fall below Day-1 baseline
  if ((trustBreach && trust < 42) || trust <= 14 || (strainedMemory && trust <= 32)) {
    const tone: VoiceTone = 'strained';
    const greetings: Record<string, string> = {
      maya: '“If this is about the schedule, put it in writing. I’d rather we didn’t guess who said what.”',
      theo: '“Give me the exact numbers and I’ll check them. I’m keeping my head down until the floor steadies.”',
      jules: '“I have a minute, though I’m being careful with what I promise people right now.”',
      leon: '“Tell me what’s actually ready to ship. Accounts can’t carry another surprise this week.”',
      morgan: '“Let’s keep this brief and concrete. I need to see follow-through before we talk next steps.”',
    };
    const reason = memory
      ? `Trust fell to ${Math.round(trust)}/100 — ${memory}`
      : trustBreach
        ? `Trust fell sharply (${Math.round(trust)}/100) after an earlier call put ${name} on the spot.`
        : `Trust has slipped to ${Math.round(trust)}/100 after recent friction on the floor.`;
    return {
      npcId,
      name,
      greeting: (keepsake ? keepsakeGreeting(npcId, tone, keepsake.used > 0) : undefined) ?? greetings[npcId] ?? greetings.maya,
      reason,
      tone,
      keepsakeNote: keepsakeCallback(state, npcId, tone),
      promiseNote,
    };
  }

  // 2. High rivalry / competition
  if (rivalry >= 45) {
    const tone: VoiceTone = 'guarded';
    const greetings: Record<string, string> = {
      maya: '“Morning. I saw your name on the deck already—let’s make sure both halves of the work are visible.”',
      theo: '“You move fast when people are watching. Just don’t skip the verification pass to get there first.”',
      jules: '“Everyone’s measuring who gets credit this week. Let’s try not to let it turn the room cold.”',
      leon: '“I hear the studio side is claiming the turnaround. Clients remember who actually held the room.”',
      morgan: '“Ambition is useful when it lifts the work instead of elbowing the desk next to yours.”',
    };
    const reason = memory
      ? `Rivalry is high (${Math.round(rivalry)}/100) — ${memory}`
      : `Rivalry has climbed to ${Math.round(rivalry)}/100 as credit and visibility feel contested.`;
    return {
      npcId,
      name,
      greeting: greetings[npcId] ?? greetings.maya,
      reason,
      tone,
      keepsakeNote: keepsakeCallback(state, npcId, tone),
      promiseNote,
    };
  }

  // 3. Low morale or visible exhaustion
  if (morale <= 44 || mood <= 42) {
    const tone: VoiceTone = 'guarded';
    const greetings: Record<string, string> = {
      maya: '“Sorry—I’m on my third cup and still behind on comments. Everything feels a little loud today.”',
      theo: '“The numbers are holding, barely. Give me ten quiet minutes before we add anything else to the board.”',
      jules: '“People are quieter than usual. You can feel it before anyone opens their laptop.”',
      leon: '“We’re patching gaps faster than we’re closing them. One calm handover would go a long way.”',
      morgan: '“The studio is stretched thin. I can see it in the pace, and clients will feel it next.”',
    };
    const causeParts: string[] = [];
    if (policy === 'growth') causeParts.push('the aggressive growth pace');
    if (floorMisses > 0) causeParts.push(`${floorMisses} missed floor ${floorMisses === 1 ? 'incident' : 'incidents'}`);
    if (lastCase?.record.status === 'missed') causeParts.push(`an unresolved case (${lastCase.title})`);
    if (blamedChoice) causeParts.push('unresolved tension over who carried the blame');
    const reason = causeParts.length
      ? `Morale is strained (${Math.round(morale)}/100) because of ${causeParts.join(' and ')}.`
      : `Morale has dipped to ${Math.round(morale)}/100 and ${name} is feeling the weight of the week.`;
    return {
      npcId,
      name,
      greeting: (keepsake ? keepsakeGreeting(npcId, tone, keepsake.used > 0) : undefined) ?? greetings[npcId] ?? greetings.maya,
      reason,
      tone,
      keepsakeNote: keepsakeCallback(state, npcId, tone),
      promiseNote,
    };
  }

  // 4. High trust & warm bond (with real shared-moments keepsake callback or morale lift)
  if (trust >= 48 || relation >= 52 || (morale >= 76 && trust >= 30)) {
    const tone: VoiceTone = 'warm';
    const warmGreetings: Record<string, string> = {
      maya: '“Hey—good timing. I kept a clean margin on the review so we can shape the finish together.”',
      theo: '“Glad it’s you. The numbers finally line up, and you’re the one person who won’t rush past the detail.”',
      jules: '“You’ve steadied the room this week. People are actually laughing by the kettle again.”',
      leon: '“Morning. Clean handovers all week—makes it easy to back your calls with clients.”',
      morgan: '“I appreciate how you’ve been carrying the work. Client confidence is up because the team feels steady.”',
    };
    const reasonParts: string[] = [];
    if (memory) reasonParts.push(memory);
    else if (trustBacked) reasonParts.push('you backed them when a hard call landed');
    if (morale >= 76) reasonParts.push(`team morale is strong (${Math.round(morale)}/100)`);
    if (floorSuccess >= 2) reasonParts.push(`${floorSuccess} smooth floor saves`);
    if (policy === 'craft') reasonParts.push('a craft-first studio pace');
    const reason = reasonParts.length
      ? `Trust is high (${Math.round(trust)}/100): ${reasonParts.slice(0, 2).join('; ')}.`
      : `Trust has grown to ${Math.round(trust)}/100 through steady follow-through.`;
    return {
      npcId,
      name,
      greeting: (keepsake ? keepsakeGreeting(npcId, tone, keepsake.used > 0) : undefined) ?? warmGreetings[npcId] ?? warmGreetings.maya,
      reason,
      tone,
      keepsakeNote: keepsakeCallback(state, npcId, tone),
      promiseNote,
    };
  }

  // 5. Client confidence drop specifically noted by Morgan / Maya
  if (confidence <= 45 && (npcId === 'morgan' || npcId === 'maya')) {
    const tone: VoiceTone = 'guarded';
    return {
      npcId,
      name,
      greeting: npcId === 'morgan'
        ? '“Clients are asking sharper questions about our dates. Let’s make the next delivery indisputable.”'
        : '“The client emails are shorter than they used to be. One clean handoff would reset the tone.”',
      reason: `Client confidence has dipped to ${Math.round(confidence)}/100—every promise needs visible proof right now.`,
      tone,
      keepsakeNote: keepsakeCallback(state, npcId, tone),
      promiseNote,
    };
  }

  // 6. Steady baseline / remembered conversation / gentle keepsake nod
  const tone: VoiceTone = 'steady';
  const steadyGreetings: Record<string, string> = {
    maya: '“Morning. I’ve got the deck open if you want to compare notes before the afternoon rush.”',
    theo: '“Quiet morning so far. Let’s keep the queue tidy before anyone invents an emergency.”',
    jules: '“Hey—how’s your pace holding up today? Remember the kettle isn’t only for emergencies.”',
    leon: '“All calm on the floor right now. Let me know when the next packet is ready to move.”',
    morgan: '“Good morning. Keep an eye on both the deadline and the people carrying it.”',
  };
  const reason = memory
    ? `Steady footing (${Math.round(trust)} trust) — ${memory}`
    : policy === 'craft'
      ? `Steady footing (${Math.round(trust)} trust) under a careful craft pace.`
      : `Steady footing (${Math.round(trust)} trust · ${Math.round(morale)} team morale).`;
  return {
    npcId,
    name,
    greeting: (keepsake ? keepsakeGreeting(npcId, tone, keepsake.used > 0) : undefined) ?? steadyGreetings[npcId] ?? steadyGreetings.maya,
    reason,
    tone,
    keepsakeNote: keepsakeCallback(state, npcId, tone),
    promiseNote,
  };
}

export function officeEmptyDeskStory(
  state: GameState,
  rawId: string,
  currentStation?: string,
  currentActivity?: string,
): OfficeEmptyDeskStory {
  const npcId = normalizeNpcId(rawId);
  const name = NAMES[npcId] ?? 'Colleague';
  const role = ROLES[npcId] ?? 'Meridian Studio';
  const col = state.officeLife?.colleagues?.[npcId];
  const station = currentStation ?? npcId;
  const activity = currentActivity ?? 'Working';
  const ownDesk = !/Helping on the floor/.test(activity) && (station === npcId || station === 'desk' || (npcId === 'morgan' && station === 'boss'));
  const isAway = !ownDesk;
  const trust = col?.trust ?? 50;
  const mood = col?.mood ?? 65;
  const morale = state.officeLife?.morale ?? 66;
  const mayaTheoBond = state.officeLife?.bonds?.['maya-theo'] ?? 58;
  const lastMem = recentMemoryText(state, npcId);
  const person = asPerson(npcId);
  const hasKeepsake = !!(person && state.personalLife?.moments?.shelf?.[person]);

  if (!isAway) {
    const deskCue = trust <= 14 || mood <= 42 ? 'tense' : trust >= 48 || morale >= 76 ? 'warm' : 'steady';
    return {
      npcId,
      name,
      role,
      isAway: false,
      title: `${name}’s desk`,
      headline: `${name} is right here.`,
      story: deskCue === 'tense'
        ? `Folders are squared tightly along the edge of the blotter and the monitor faces away from the aisle. ${name} is keeping work guarded.`
        : deskCue === 'warm'
          ? `Sketched margins, an open notebook, and a warm mug sit beside the keyboard—the easy clutter of a desk where people feel trusted.`
          : `Notes are stacked cleanly beside the monitor while ${name} works through the morning queue.`,
      detail: lastMem ?? `${name} is ${activity.toLowerCase()}.`,
      deskCue,
    };
  }

  if (/Helping on the floor/.test(activity)) {
    return {
      npcId,
      name,
      role,
      isAway: true,
      title: `${name}’s empty desk`,
      headline: 'Chair pushed back mid-sentence.',
      story: `A checklist lies open beside a cooling mug. ${name} left their seat to help keep the studio floor moving rather than let a bottleneck land on you alone.`,
      detail: `Trust (${Math.round(trust)}/100) and shared momentum pulled them onto the floor.`,
      deskCue: 'warm',
    };
  }

  if (station === 'lounge' && (mood < 48 || morale < 50)) {
    return {
      npcId,
      name,
      role,
      isAway: true,
      title: `${name}’s empty desk`,
      headline: 'Stepped away for air.',
      story: `The monitor has gone dark and an unfinished review sits face-down under a pen. ${name} headed to the lounge to catch their breath after a heavy stretch (mood ${Math.round(mood)}, team morale ${Math.round(morale)}).`,
      detail: lastMem ?? 'Low morale shows up first as empty chairs and quiet breaks.',
      deskCue: 'tense',
    };
  }

  if (station === 'water' && (npcId === 'maya' || npcId === 'theo') && mayaTheoBond < 50) {
    return {
      npcId,
      name,
      role,
      isAway: true,
      title: `${name}’s empty desk`,
      headline: 'Taking lunch apart.',
      story: `A folded napkin sits untouched beside the keyboard. ${name} drifted to the water cooler alone—the bond between Maya and Theo (${Math.round(mayaTheoBond)}/100) has cooled enough that they’re keeping separate corners.`,
      detail: 'When colleagues stop sharing breaks, small handovers start needing extra meetings.',
      deskCue: 'tense',
    };
  }

  if (station === 'coffee' || station === 'water') {
    return {
      npcId,
      name,
      role,
      isAway: true,
      title: `${name}’s empty desk`,
      headline: mood >= 68 ? 'A brief breather by the kettle.' : 'Away for a reset.',
      story: mood >= 68
        ? `A bright sticky note marks the next milestone while ${name} steps over to ${station === 'coffee' ? 'the coffee bar' : 'the water cooler'}.${hasKeepsake ? ' A quiet ease has lingered since your shared moment.' : ''}`
        : `The chair is angled toward the aisle and the coffee mug is missing—${name} went to refill and clear their head before the next deadline.`,
      detail: lastMem ?? `Currently: ${activity}.`,
      deskCue: mood >= 68 ? 'warm' : 'steady',
    };
  }

  if (station === 'meeting' || station === 'archive' || station === 'printer') {
    const placeName = station === 'meeting' ? 'the meeting table' : station === 'archive' ? 'the archive shelves' : 'the print corner';
    return {
      npcId,
      name,
      role,
      isAway: true,
      title: `${name}’s empty desk`,
      headline: `Pulled away to ${placeName}.`,
      story: `An open folder and clipped drafts wait beside the keyboard. ${name} is over at ${placeName} (${activity.toLowerCase()}) keeping today’s commitments moving.`,
      detail: lastMem ?? `Team morale ${Math.round(morale)} · ${name}’s trust ${Math.round(trust)}.`,
      deskCue: 'busy',
    };
  }

  return {
    npcId,
    name,
    role,
    isAway: true,
    title: `${name}’s empty desk`,
    headline: 'Stepped away for a moment.',
    story: `The monitor hums softly over a neat stack of notes while ${name} is away (${activity.toLowerCase()}).`,
    detail: lastMem ?? `Trust ${Math.round(trust)} · Mood ${Math.round(mood)}.`,
    deskCue: 'steady',
  };
}

export function officeClientPromiseNote(state: GameState, projectId?: string): OfficeClientVoice {
  const pressure = state.pressure;
  const confidence = state.officeLife?.confidence ?? 62;
  const standing = pressure?.standing ?? 62;
  const projects = pressure?.projects ?? [];
  const active = (projectId ? projects.find(p => p.id === projectId) : projects.find(p => p.status === 'active')) ?? projects[0];
  const history = pressure?.history ?? [];
  const missedHistory = [...history].reverse().find(h => h.status === 'missed');
  const deliveredHistory = [...history].reverse().find(h => h.status === 'delivered');
  const missedProject = [...projects].reverse().find(p => p.status === 'missed');
  const deliveredProject = [...projects].reverse().find(p => p.status === 'delivered');
  const speaker = active?.client ?? missedProject?.client ?? deliveredProject?.client ?? 'Client desk';

  if (standing <= 38 || active?.recovery) {
    const refTitle = missedProject?.title ?? missedHistory?.title ?? 'the last commission';
    return {
      speaker,
      quote: `“We heard everything was under control on ${refTitle} until the clock ran out. Show us steady milestones this time, not reassurance.”`,
      reason: `Client standing fell to ${Math.round(standing)}/100${active?.recovery ? ' — this recovery commission is a chance to rebuild trust' : ' following a missed deadline'}.`,
      tone: 'strained',
    };
  }

  if (active?.extended) {
    return {
      speaker,
      quote: `“We moved the calendar once for ${active.title} because you asked early. Keep this delivery clean and we’ll remember the candor.”`,
      reason: `Deadline was extended on ${active.title}; clients are watching whether the extra time translates into quality.`,
      tone: 'guarded',
    };
  }

  if (active?.escalated || active?.scope === 'lean') {
    return {
      speaker,
      quote: `“We trimmed ${active.title} down to the essentials you promised you could finish well. Don’t make us regret cutting the rest.”`,
      reason: `Scope was narrowed on ${active.title} to protect the schedule and the team.`,
      tone: 'guarded',
    };
  }

  if (active?.setback === 'active') {
    return {
      speaker,
      quote: `“We’re waiting on how Meridian answers the snag in ${active.title}. How you handle a problem tells us more than an easy week.”`,
      reason: `An active setback on ${active.title} is testing client confidence (${Math.round(confidence)}/100).`,
      tone: 'guarded',
    };
  }

  if (missedProject || missedHistory) {
    const ref = missedProject?.title ?? missedHistory?.title ?? 'an earlier deadline';
    return {
      speaker,
      quote: `“We remember the slip on ${ref}. We’re still at the table, but we’re reading every timeline a little more closely.”`,
      reason: `Client standing (${Math.round(standing)}/100) still reflects ${ref}.`,
      tone: 'strained',
    };
  }

  if (deliveredProject || deliveredHistory) {
    const ref = deliveredProject?.title ?? deliveredHistory?.title ?? 'your last delivery';
    return {
      speaker,
      quote: `“You kept your word on ${ref}. That’s why we’re willing to trust Meridian with the next piece.”`,
      reason: `Standing (${Math.round(standing)}/100) and client confidence (${Math.round(confidence)}/100) rose from kept promises.`,
      tone: 'warm',
    };
  }

  const caseEffect = latestCaseOutcome(state);
  if (caseEffect && confidence <= 52) {
    return {
      speaker,
      quote: `“After how ${caseEffect.title.toLowerCase()} played out, we’d rather hear the real constraints early than a polished excuse later.”`,
      reason: `Client confidence (${Math.round(confidence)}/100) dipped after ${caseEffect.title}.`,
      tone: 'guarded',
    };
  }

  if (confidence >= 74 && standing >= 70) {
    return {
      speaker,
      quote: '“Your team has been calm, punctual, and honest about trade-offs. We’re happy to keep building with Meridian.”',
      reason: `High client confidence (${Math.round(confidence)}/100) earned through reliable deliveries and clear pacing.`,
      tone: 'warm',
    };
  }

  return {
    speaker,
    quote: active
      ? `“We signed ${active.title} on the strength of Meridian’s reputation. Keep the promise small enough to deliver cleanly.”`
      : '“Clients judge Meridian by the promises that survive a busy afternoon.”',
    reason: `Client standing is ${Math.round(standing)}/100 and confidence is ${Math.round(confidence)}/100.`,
    tone: 'steady',
  };
}

export function officeTeamPulseStory(state: GameState): OfficeTeamPulse {
  const life = state.officeLife;
  const morale = Math.round(life?.morale ?? 66);
  const policy = life?.policy ?? 'balanced';
  const floorMisses = state.floor?.misses ?? 0;
  const floorSuccess = state.floor?.successes ?? 0;
  const cases = life?.cases ?? [];
  const lastCase = latestCaseOutcome(state);
  const lowMoodCount = Object.values(life?.colleagues ?? {}).filter(c => c.mood < 48).length;
  const highTrustCount = Object.values(life?.colleagues ?? {}).filter(c => c.trust >= 45).length;

  let moraleNote: string;
  if (morale >= 75) {
    moraleNote = highTrustCount >= 2
      ? `Lifted by strong trust across the floor (${highTrustCount} close colleagues) and a sustainable ${policy} pace.`
      : `Lifted by steady pacing (${policy}) and kept commitments${floorSuccess ? ` across ${floorSuccess} floor saves` : ''}.`;
  } else if (morale <= 48) {
    const reasons: string[] = [];
    if (policy === 'growth') reasons.push('the growth push');
    if (lowMoodCount > 0) reasons.push(`${lowMoodCount} drained ${lowMoodCount === 1 ? 'colleague' : 'colleagues'}`);
    if (floorMisses > 0) reasons.push(`${floorMisses} missed floor ${floorMisses === 1 ? 'call' : 'calls'}`);
    if (lastCase?.record.status === 'missed') reasons.push(`an unanswered case (${lastCase.title})`);
    moraleNote = reasons.length
      ? `Weighed down by ${reasons.join(', ')}.`
      : 'Weighed down by accumulated pressure; a steadier pace or direct check-in will help.';
  } else if (cases.some(c => c.status === 'resolved' && /blame|credit|solo/i.test(c.choice))) {
    moraleNote = 'Cautious since credit and blame were contested on a recent call; people are watching how fault is handled.';
  } else {
    moraleNote = policy === 'growth'
      ? 'Holding for now, though the growth policy adds quiet fatigue each afternoon.'
      : policy === 'craft'
        ? 'Calm and deliberate under a craft-first rhythm.'
        : 'Even-keeled—people have room to breathe and notice when you check in.';
  }

  const clientVoice = officeClientPromiseNote(state);
  return {
    moraleNote,
    confidenceNote: clientVoice.reason,
  };
}
