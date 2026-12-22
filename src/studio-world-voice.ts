import type { StudioCareer, StudioData, StudioProject, StudioWorker } from './studio-contract.ts';

export type StudioVoiceTone = 'warm' | 'guarded' | 'strained' | 'steady';

export interface StudioWorkerVoice {
  workerId: string;
  greeting: string;
  moraleReason: string;
  whisper: string;
  tone: StudioVoiceTone;
  echo?: string;
}

export interface StudioStatusTag {
  label: string;
  toneClass: string;
}

export function studioWorkerStatusTag(
  worker: StudioWorker,
  baseLabel: string,
  voice: StudioWorkerVoice,
  blocked: boolean,
): StudioStatusTag {
  if (blocked) return { label: baseLabel, toneClass: 'is-danger' };
  if (worker.warningDays > 0 || voice.tone === 'strained') {
    return { label: `At risk · ${baseLabel}`, toneClass: 'is-danger' };
  }
  if (worker.onBreak) return { label: baseLabel, toneClass: 'is-citrus' };
  if (voice.tone === 'guarded' && worker.morale < 52) {
    return { label: `Strained · ${baseLabel}`, toneClass: 'is-guarded' };
  }
  if (voice.tone === 'warm' && worker.morale >= 75) {
    return { label: baseLabel, toneClass: 'is-good' };
  }
  return { label: baseLabel, toneClass: '' };
}

export interface StudioEmptyDeskStory {
  deskId: string;
  occupiedBy?: string;
  visualKind: 'occupied' | 'resigned' | 'rival' | 'dismissed' | 'spare';
  label: string;
  title: string;
  story: string;
  detail: string;
}

export interface StudioClientVoice {
  clientName: string;
  quote: string;
  reason: string;
  tone: StudioVoiceTone;
}

interface DepartedDeskRecord {
  key: string;
  name: string;
  role: string;
  kind: 'resigned' | 'rival' | 'dismissed';
  day?: number;
  daysLeft?: number;
  rivalName?: string;
  reason: string;
}

function studioClock(state: StudioData): number {
  return (Math.max(1, state.day) - 1) * 480 + (state.minute ?? 0);
}

function projectQuality(project: StudioProject): number {
  return project.qualityWeight > 0 ? Math.round(project.qualitySum / project.qualityWeight) : 0;
}

function workerCareer(state: StudioData, workerId: string): StudioCareer | undefined {
  return (state.careers ?? []).find(c => c.workerId === workerId);
}

function workerLogs(state: StudioData, worker: StudioWorker) {
  return (state.logs ?? []).filter(l => l.title.includes(worker.name) || l.text.includes(worker.name));
}

function departedRecords(state: StudioData): DepartedDeskRecord[] {
  const records: DepartedDeskRecord[] = [];
  const seenNames = new Set<string>();
  const activeIds = new Set((state.workers ?? []).map(w => w.id));
  const nowMin = studioClock(state);

  // 1. Departed teammates archived in alumni (rival engagements, resignations, or dismissals)
  for (const alum of state.life?.alumni ?? []) {
    if (activeIds.has(alum.id)) continue;
    const offerArc = (state.stories?.arcs ?? []).find(
      a => a.kind === 'offer' && a.workerId === alum.id && a.path.includes('departed'),
    );
    const resignedLog = (state.logs ?? []).find(
      l => l.title.includes(`${alum.name} resigned`) || l.text.includes(`${alum.name} resigned`),
    );
    const dismissedLog = (state.logs ?? []).find(
      l => l.title.includes(`${alum.name} moved on`) || l.text.includes(`${alum.name} left`),
    );
    seenNames.add(alum.name);

    if (offerArc) {
      const daysLeft = Math.max(0, Math.ceil((offerArc.nextAt - nowMin) / 480));
      records.push({
        key: `alumni:${alum.id}`,
        name: alum.name,
        role: alum.role,
        kind: 'rival',
        day: offerArc.memories.at(-1)?.day,
        daysLeft,
        rivalName: offerArc.rival ?? 'a rival studio',
        reason: offerArc.memories.at(-1)?.text
          ?? `${alum.name} stepped away for a short specialist engagement${daysLeft > 0 ? ` (${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} remaining)` : ''}.`,
      });
    } else if (resignedLog) {
      records.push({
        key: `alumni:${alum.id}`,
        name: alum.name,
        role: alum.role,
        kind: 'resigned',
        day: resignedLog.day,
        reason: resignedLog.text,
      });
    } else if (dismissedLog) {
      records.push({
        key: `alumni:${alum.id}`,
        name: alum.name,
        role: alum.role,
        kind: 'dismissed',
        day: dismissedLog.day,
        reason: dismissedLog.text,
      });
    } else {
      records.push({
        key: `alumni:${alum.id}`,
        name: alum.name,
        role: alum.role,
        kind: 'resigned',
        reason: `${alum.name} left the studio after a rough stretch.`,
      });
    }
  }

  // 2. Resignations / dismissals captured in logs (even if not in alumni)
  for (const log of state.logs ?? []) {
    const resignedMatch = log.title.match(/^(.+?) resigned$/);
    if (resignedMatch) {
      const who = resignedMatch[1];
      if (!seenNames.has(who) && !(state.workers ?? []).some(w => w.name === who)) {
        seenNames.add(who);
        records.push({
          key: `log:${log.id}`,
          name: who,
          role: 'Former teammate',
          kind: 'resigned',
          day: log.day,
          reason: log.text,
        });
      }
      continue;
    }
    const dismissedMatch = log.title.match(/^(.+?) moved on$/);
    if (dismissedMatch) {
      const who = dismissedMatch[1];
      if (!seenNames.has(who) && !(state.workers ?? []).some(w => w.name === who)) {
        seenNames.add(who);
        records.push({
          key: `log:${log.id}`,
          name: who,
          role: 'Former teammate',
          kind: 'dismissed',
          day: log.day,
          reason: log.text,
        });
      }
    }
  }

  return records;
}

export function studioEmptyDeskStory(state: StudioData, deskId: string): StudioEmptyDeskStory {
  const occupant = (state.workers ?? []).find(w => w.deskId === deskId);
  if (occupant) {
    const voice = studioWorkerVoice(state, occupant.id);
    return {
      deskId,
      occupiedBy: occupant.id,
      visualKind: 'occupied',
      label: occupant.founder ? 'Your desk' : `${occupant.name}’s desk`,
      title: occupant.founder ? 'Founder workstation' : `${occupant.name}’s workstation`,
      story: voice.greeting,
      detail: voice.moraleReason,
    };
  }

  const emptyDesks = (state.furniture ?? [])
    .filter(f => f.kind === 'desk' && !(state.workers ?? []).some(w => w.deskId === f.id))
    .map(f => f.id);
  const emptyIndex = emptyDesks.indexOf(deskId);
  const departed = departedRecords(state);
  const match = emptyIndex >= 0 ? departed[emptyIndex] : undefined;

  if (match) {
    if (match.kind === 'resigned') {
      return {
        deskId,
        visualKind: 'resigned',
        label: `${match.name}’s empty desk`,
        title: `${match.name}’s empty desk`,
        story: `The monitor is dark and the blotter is wiped clean, save for a folded handover note${match.day ? ` from Day ${match.day}` : ''}. ${match.name} resigned after morale stayed too low for too many evenings.`,
        detail: match.reason,
      };
    }
    if (match.kind === 'rival') {
      const daysCopy = match.daysLeft && match.daysLeft > 0
        ? `They may be open to returning in ${match.daysLeft} ${match.daysLeft === 1 ? 'day' : 'days'}.`
        : 'They are back in the hiring pool if you want to invite them home.';
      return {
        deskId,
        visualKind: 'rival',
        label: `${match.name}’s empty desk`,
        title: `${match.name}’s empty desk`,
        story: `A tidy box of reference prints sits tucked beside the monitor. ${match.name} left for ${match.rivalName ?? 'a rival engagement'}${match.day ? ` on Day ${match.day}` : ''}, carrying the reputation they built here.`,
        detail: `${match.reason} ${daysCopy}`.trim(),
      };
    }
    return {
      deskId,
      visualKind: 'dismissed',
      label: `${match.name}’s former desk`,
      title: `${match.name}’s former desk`,
      story: `The chair is pushed neatly under a cleared desk${match.day ? ` since Day ${match.day}` : ''}. The rest of the studio still remembers how quietly ${match.name} packed up.`,
      detail: match.reason,
    };
  }

  return {
    deskId,
    visualKind: 'spare',
    label: 'Spare desk',
    title: 'An open workstation',
    story: 'A clean blotter, a waiting chair, and a monitor that hasn’t been woken yet. Every new hire needs a desk before they can join the floor.',
    detail: 'Visit Team → Hiring when cash and pipeline are ready for another pair of hands.',
  };
}

export function studioWorkerVoice(state: StudioData, workerId: string): StudioWorkerVoice {
  const worker = (state.workers ?? []).find(w => w.id === workerId);
  if (!worker) {
    return {
      workerId,
      greeting: '“Ready when you are.”',
      moraleReason: 'Part of the studio floor.',
      whisper: 'Ready when you are.',
      tone: 'steady',
    };
  }

  const career = workerCareer(state, worker.id);
  const request = career?.request ?? null;
  const creditArc = (state.stories?.arcs ?? []).find(a => a.kind === 'credit' && a.workerId === worker.id);
  const mentorArc = (state.stories?.arcs ?? []).find(
    a => a.kind === 'mentorship' && (a.workerId === worker.id || a.partnerId === worker.id),
  );
  const recentDepartures = departedRecords(state);
  const logs = workerLogs(state, worker);
  const brokenPromiseLog = logs.find(
    l => l.kind === 'bad' && /promise broken|never got an answer|unkept/i.test(`${l.title} ${l.text}`),
  );
  const keptPromiseLog = logs.find(
    l => l.kind === 'good' && /promise kept|personal milestone/i.test(`${l.title} ${l.text}`),
  );
  const activeIds = new Set((state.workers ?? []).map(w => w.id));
  const ownBonds = (state.life?.bonds ?? []).filter(
    b => (b.a === worker.id || b.b === worker.id) && activeIds.has(b.a) && activeIds.has(b.b),
  );
  const weakestBond = [...ownBonds].sort((a, b) => a.trust - b.trust)[0];
  const strongestBond = [...ownBonds].sort((a, b) => b.trust - a.trust)[0];
  const partnerName = (b: { a: string; b: string }) => {
    const otherId = b.a === worker.id ? b.b : b.a;
    return state.workers.find(w => w.id === otherId)?.name ?? 'a teammate';
  };
  const absorbedProject = (state.projects ?? []).find(p => p.production?.change?.status === 'absorb');
  const lastDelivered = [...(state.projects ?? [])].reverse().find(p => p.status === 'delivered');
  const memoryEcho = (() => {
    if (request?.status === 'broken') {
      return `Still remembers the unmet promise “${request.title}” (due Day ${request.dueDay}).`;
    }
    if (request?.status === 'kept') {
      return `Still remembers you keeping “${request.title}”.`;
    }
    if (request?.status === 'raised') {
      return `Still remembers the raise that answered “${request.title}”.`;
    }
    if (creditArc?.memories?.length) {
      const m = creditArc.memories[creditArc.memories.length - 1];
      return `Remembers Day ${m.day}: ${m.title}.`;
    }
    if (career?.completedDay) {
      return `Carries the pride of reaching “${career.ambition}” on Day ${career.completedDay}.`;
    }
    if (absorbedProject) {
      return `Remembers absorbing extra scope for ${absorbedProject.brief.client} on “${absorbedProject.brief.title}”.`;
    }
    if (lastDelivered && !worker.founder) {
      return `Still buoyed by shipping “${lastDelivered.brief.title}” together.`;
    }
    return undefined;
  })();

  // 1. Founder voice
  if (worker.founder) {
    if (worker.fatigue >= 75) {
      return {
        workerId: worker.id,
        greeting: '“Your shoulders are tight—the studio needs your judgement more than another late hour.”',
        moraleReason: `Fatigue at ${Math.round(worker.fatigue)}% from carrying hands-on sessions and pace.`,
        whisper: 'One more check, then a breath.',
        tone: 'strained',
      };
    }
    if (recentDepartures.length > 0 && recentDepartures[0].kind === 'resigned') {
      return {
        workerId: worker.id,
        greeting: `“${recentDepartures[0].name}’s chair is still empty. The pace we choose shows up in who stays.”`,
        moraleReason: `Morale (${Math.round(worker.morale)}%) carries the weight of ${recentDepartures[0].name}’s resignation.`,
        whisper: `Still noticing ${recentDepartures[0].name}’s empty chair.`,
        tone: 'guarded',
      };
    }
    if (state.delivered >= 2 && worker.morale >= 72) {
      return {
        workerId: worker.id,
        greeting: '“The floor has a rhythm now—people know what good work looks like without being chased.”',
        moraleReason: `Morale is strong (${Math.round(worker.morale)}%) after ${state.delivered} delivered commissions.`,
        whisper: 'This is starting to feel like a real studio.',
        tone: 'warm',
      };
    }
    return {
      workerId: worker.id,
      greeting: '“Every promise we sign shapes the week for the people sitting beside us.”',
      moraleReason: `Running at ${state.policy} pace · ${Math.round(worker.morale)}% morale.`,
      whisper: 'One clean milestone at a time.',
      tone: 'steady',
    };
  }

  // 2. Resignation danger / warning days
  if (worker.warningDays > 0 || worker.morale <= 32) {
    const causes: string[] = [];
    if (state.policy === 'crunch') causes.push('crunch hours');
    if (worker.fatigue >= 70) causes.push(`high fatigue (${Math.round(worker.fatigue)}%)`);
    if (request?.status === 'broken' || brokenPromiseLog) causes.push('an unkept career promise');
    if (creditArc?.path.includes('studio-first') || creditArc?.path.includes('private-thanks')) {
      causes.push('uncredited work');
    }
    if (recentDepartures.some(d => d.kind === 'dismissed' || d.kind === 'resigned')) {
      causes.push('watching a teammate leave');
    }
    const causeText = causes.length ? causes.join(' and ') : 'sustained pressure without recovery';
    return {
      workerId: worker.id,
      greeting: worker.warningDays >= 2
        ? '“I’ve started clearing my desk at night just in case. Tell me straight if the pace isn’t going to change.”'
        : '“I’m running on fumes. If every week looks like this one, I can’t pretend I’ll still be here.”',
      moraleReason: `Morale fell to ${Math.round(worker.morale)}% from ${causeText}${worker.warningDays > 0 ? ` (${worker.warningDays}/3 low-morale evenings)` : ''}.`,
      whisper: worker.warningDays >= 2 ? 'One more night like this and I’m packing my mug.' : 'This pace isn’t sustainable.',
      tone: 'strained',
      echo: memoryEcho,
    };
  }

  // 3. Unkept promise or uncredited authorship tension
  const uncredited = !!creditArc
    && (creditArc.path.includes('studio-first') || creditArc.path.includes('private-thanks'))
    && !creditArc.path.includes('correct-record');
  if (request?.status === 'broken' || brokenPromiseLog || uncredited) {
    return {
      workerId: worker.id,
      greeting: uncredited
        ? '“I’ll finish the brief cleanly. Just don’t ask me to pretend whose name went on the last one.”'
        : request?.status === 'broken'
          ? `“I keep thinking back to ‘${request.title}’. We put a date on it, and the week moved on without it.”`
          : '“We talked about where my role was headed, and then the week moved on without it.”',
      moraleReason: uncredited
        ? `Morale (${Math.round(worker.morale)}%) cooled after credit stayed under the studio name.`
        : `Morale (${Math.round(worker.morale)}%) dipped after an earlier career promise went unmet.`,
      whisper: uncredited
        ? 'Still thinking about whose name went on the work.'
        : request?.status === 'broken'
          ? `Still thinking about “${request.title}”.`
          : 'I remember what we agreed to.',
      tone: 'guarded',
      echo: memoryEcho,
    };
  }

  // 4. Crunch strain or high fatigue or strained teammate bond
  if (state.policy === 'crunch' || worker.fatigue >= 72 || (weakestBond && weakestBond.trust < 40)) {
    if (weakestBond && weakestBond.trust < 40) {
      const other = partnerName(weakestBond);
      return {
        workerId: worker.id,
        greeting: `“I’m keeping my files self-contained right now—handovers with ${other} have been sharp lately.”`,
        moraleReason: `Working trust with ${other} dropped to ${Math.round(weakestBond.trust)}/100; mediation can clear the air.`,
        whisper: `Keeping my head down around ${other}.`,
        tone: 'guarded',
        echo: memoryEcho,
      };
    }
    return {
      workerId: worker.id,
      greeting: state.policy === 'crunch'
        ? '“We’ll hit the date, sure. Just know the edges are starting to fray under crunch.”'
        : '“Give me ten minutes off the screen and I’ll stop misreading the same line twice.”',
      moraleReason: state.policy === 'crunch'
        ? `Morale (${Math.round(worker.morale)}%) is slipping under Crunch hours (fatigue ${Math.round(worker.fatigue)}%).`
        : `Fatigue reached ${Math.round(worker.fatigue)}%—a lounge break or calmer pace will restore craft.`,
      whisper: state.policy === 'crunch' ? 'Crunch buys hours today and bills us tomorrow.' : 'Need a quiet ten minutes.',
      tone: 'guarded',
      echo: memoryEcho,
    };
  }

  // 5. Recent departure casting a shadow
  if (recentDepartures.length > 0 && worker.morale < 66) {
    const last = recentDepartures[0];
    return {
      workerId: worker.id,
      greeting: `“The room feels quieter with ${last.name}’s desk empty. Makes you pay attention to how we run things.”`,
      moraleReason: `Morale (${Math.round(worker.morale)}%) is watchful after ${last.name} ${last.kind === 'dismissed' ? 'was let go' : 'left'}.`,
      whisper: `Weird seeing ${last.name}’s chair empty.`,
      tone: 'guarded',
      echo: memoryEcho,
    };
  }

  // 6. Active promised career request being watched
  if (request && request.status === 'promised') {
    return {
      workerId: worker.id,
      greeting: `“I’ve got my eye on what we agreed—${request.title.toLowerCase()}. Good to know we’re building toward something real.”`,
      moraleReason: `Active promise: ${request.title} (due Day ${request.dueDay}) · Morale ${Math.round(worker.morale)}%.`,
      whisper: `Holding onto that promise for Day ${request.dueDay}.`,
      tone: worker.morale >= 70 ? 'warm' : 'steady',
      echo: memoryEcho,
    };
  }

  // 7. High morale lift (named author, kept promise, milestone, craft pace, strong bond, mentorship)
  if (worker.morale >= 75) {
    const lifts: string[] = [];
    if (creditArc?.path.includes('name-author') || creditArc?.path.includes('correct-record')) {
      lifts.push('public credit on their work');
    }
    if (request?.status === 'kept' || request?.status === 'raised' || keptPromiseLog) {
      lifts.push(request?.status === 'raised' ? 'a permanent raise' : 'a kept career promise');
    }
    if (career?.completedDay) lifts.push(`reaching “${career.ambition}”`);
    if (mentorArc?.path.includes('lesson-complete')) lifts.push('protected mentorship time');
    if (state.policy === 'craft') lifts.push('a Craft-first pace');
    if (strongestBond && strongestBond.trust >= 70) lifts.push(`high trust with ${partnerName(strongestBond)}`);
    if (!lifts.length && state.delivered > 0) lifts.push('clean studio deliveries');
    if (!lifts.length) lifts.push('a humane working rhythm');
    return {
      workerId: worker.id,
      greeting: creditArc?.path.includes('name-author')
        ? '“Having my name beside the work changed how I walk in here. Let’s make the next brief even sharper.”'
        : state.policy === 'craft'
          ? '“Having room to actually finish a thought makes all the difference. Happy to take the tricky pass.”'
          : '“Good energy on the floor today. Feels like the kind of place you can stay and grow.”',
      moraleReason: `Morale improved to ${Math.round(worker.morale)}% from ${lifts.slice(0, 2).join(' and ')}.`,
      whisper: state.policy === 'craft' ? 'Nice to have time to do this right.' : 'Good rhythm on the floor today.',
      tone: 'warm',
      echo: memoryEcho,
    };
  }

  // 8. Default steady state
  return {
    workerId: worker.id,
    greeting: worker.onBreak
      ? '“Just refilling my cup—back at the desk in a minute.”'
      : '“Steady morning. Point me at the bottleneck and I’ll clear it.”',
    moraleReason: `Steady at ${Math.round(worker.morale)}% morale · ${Math.round(worker.fatigue)}% fatigue under ${state.policy} pace.`,
    whisper: worker.onBreak ? 'Catching my breath for a minute.' : 'Steady pace today.',
    tone: 'steady',
    echo: memoryEcho,
  };
}

export function studioClientPromiseQuote(state: StudioData, clientName: string, briefTitle?: string): StudioClientVoice {
  const client = (state.life?.clients ?? []).find(c => c.name === clientName);
  const clientProjects = (state.projects ?? []).filter(p => p.brief.client === clientName);
  const lostProject = [...clientProjects].reverse().find(p => p.status === 'lost');
  const deliveredProjects = clientProjects.filter(p => p.status === 'delivered');
  const latestDelivered = deliveredProjects[deliveredProjects.length - 1];
  const activeProject = clientProjects.find(p => p.status === 'active' || p.status === 'review');
  const refProject: StudioProject | undefined = latestDelivered ?? activeProject ?? lostProject;

  const clientArc = (state.stories?.arcs ?? []).find(a => a.kind === 'client' && a.client === clientName);
  const extendedLog = (state.logs ?? []).find(l =>
    clientProjects.some(p => l.id === `negotiated-${p.id}`)
    || (l.text.includes(clientName) && /extension|extra working day|more time/i.test(`${l.title} ${l.text}`)),
  );
  const concededStage = refProject?.production?.stages.find(s => s.conceded);
  const scopeChange = refProject?.production?.change;
  const trust = Math.round(client?.trust ?? 50);

  // 1. Missed deadline / broken promise
  if ((client?.lost ?? 0) > 0 || lostProject) {
    const title = lostProject?.brief.title ?? 'our earlier commission';
    return {
      clientName,
      quote: `“We still remember ${title} slipping past its deadline. If we sign ${briefTitle ? `“${briefTitle}”` : 'again'}, we need a schedule you can actually keep.”`,
      reason: `Trust dropped to ${trust}/100 after a missed promise on ${title}.`,
      tone: 'strained',
    };
  }

  // 2. Client case-study arc memory (verified proof, honest limits, or unbacked claim)
  if (clientArc && clientArc.status === 'resolved') {
    const failedEvidence = clientArc.memories.some(m => m.tone === 'bad');
    if (failedEvidence) {
      return {
        clientName,
        quote: '“The headline you asked us to sign didn’t match the evidence behind it. We need numbers we can defend next time.”',
        reason: `Trust (${trust}/100) dropped after an unverified case-study claim.`,
        tone: 'strained',
      };
    }
    if (clientArc.path.includes('audit-complete') || clientArc.memories.some(m => /put their name behind yours/i.test(m.title))) {
      return {
        clientName,
        quote: '“You didn’t just send an invoice—you backed the case study with real evidence. That’s why our board asks for your name first.”',
        reason: `Trust (${trust}/100) rose because you proved the outcome behind the work.`,
        tone: 'warm',
      };
    }
    if (clientArc.path.includes('honest-limits') || clientArc.path.includes('set-limits')) {
      return {
        clientName,
        quote: '“You were honest about what the work did and didn’t prove. We trust a studio that doesn’t inflate its own headlines.”',
        reason: `Trust (${trust}/100) reflects candor during the case-study review.`,
        tone: 'warm',
      };
    }
  }

  // 3. Quality concession on a past/current stage
  if (concededStage && refProject) {
    return {
      clientName,
      quote: `“We accepted ${concededStage.title.toLowerCase()} on “${refProject.brief.title}” with a concession. This time, hold the quality bar where we agreed.”`,
      reason: `Trust (${trust}/100) is cautious after a discounted quality concession on ${refProject.brief.title}.`,
      tone: 'guarded',
    };
  }

  // 4. Scope change promise remembered
  if (scopeChange && refProject && scopeChange.status !== 'pending') {
    if (scopeChange.status === 'absorb') {
      return {
        clientName,
        quote: `“You absorbed our late change on “${refProject.brief.title}” without making it painful. We don’t forget partners who show up like that.”`,
        reason: `Trust (${trust}/100) strengthened when you absorbed scope on ${refProject.brief.title}.`,
        tone: 'warm',
      };
    }
    if (scopeChange.status === 'paid') {
      return {
        clientName,
        quote: `“You priced the extra scope on “${refProject.brief.title}” clearly and delivered it. Straightforward terms make the next brief easy.”`,
        reason: `Trust (${trust}/100) reflects a clean paid scope agreement on ${refProject.brief.title}.`,
        tone: 'warm',
      };
    }
    if (scopeChange.status === 'protect') {
      return {
        clientName,
        quote: `“You held the boundary on “${refProject.brief.title}” to protect the launch date—fair enough, so long as the core lands cleanly.”`,
        reason: `Trust (${trust}/100) reflects keeping the original deadline intact on ${refProject.brief.title}.`,
        tone: 'steady',
      };
    }
  }

  // 5. Negotiated extension remembered
  if (extendedLog) {
    const title = refProject?.brief.title ?? 'our last brief';
    return {
      clientName,
      quote: `“We granted extra time on “${title}” when you flagged the squeeze early. Show us a calendar we don’t have to move twice.”`,
      reason: `Trust (${trust}/100) remembers the negotiated extension on ${title}.`,
      tone: 'guarded',
    };
  }

  // 6. Strong repeat delivery
  if (latestDelivered) {
    const quality = projectQuality(latestDelivered);
    const margin = quality - latestDelivered.requiredQuality;
    if (margin >= 5) {
      return {
        clientName,
        quote: `““${latestDelivered.brief.title}” landed at ${quality} quality—well past what we asked for. That’s why we came straight back to you.”`,
        reason: `Trust climbed to ${trust}/100 after exceeding the promise on ${latestDelivered.brief.title} (${client?.delivered ?? 1} delivered).`,
        tone: 'warm',
      };
    }
    return {
      clientName,
      quote: `“You delivered “${latestDelivered.brief.title}” on the terms we signed. Keep that reliability and we’ll keep bringing work here.”`,
      reason: `Trust (${trust}/100) is built on ${client?.delivered ?? 1} kept ${(client?.delivered ?? 1) === 1 ? 'delivery' : 'deliveries'}.`,
      tone: 'warm',
    };
  }

  // 7. New / prospective client explaining their priorities
  const prefLine = client?.preference === 'quality'
    ? '“We haven’t shipped together yet, and our board reads every detail. Bid honestly on quality—we’ll remember the first impression.”'
    : client?.preference === 'partnership'
      ? '“We want a studio we can talk straight with across several briefs. Keep the communication steady and we’ll grow together.”'
      : '“Keep the fee grounded and the scope clear. A fair first commission opens the door to the next one.”';
  return {
    clientName,
    quote: prefLine,
    reason: `Opening trust is ${trust}/100 — ${clientName} values ${client?.preference ?? 'clear'} commitments first.`,
    tone: 'steady',
  };
}

export function studioBondStory(state: StudioData, aId: string, bId: string): string {
  const bond = (state.life?.bonds ?? []).find(b => (b.a === aId && b.b === bId) || (b.a === bId && b.b === aId));
  const a = state.workers.find(w => w.id === aId)?.name ?? 'One teammate';
  const b = state.workers.find(w => w.id === bId)?.name ?? 'another';
  if (!bond) return `${a} and ${b} are still learning each other’s pace.`;
  const mentorArc = (state.stories?.arcs ?? []).find(arc =>
    arc.kind === 'mentorship'
    && ((arc.workerId === aId && arc.partnerId === bId) || (arc.workerId === bId && arc.partnerId === aId)),
  );
  const mediatedLog = (state.logs ?? []).find(
    l => l.text.includes(a) && l.text.includes(b) && /conversation|mediat|clear/i.test(`${l.title} ${l.text}`),
  );

  if (mentorArc?.path.includes('lesson-complete')) {
    return `Trust (${Math.round(bond.trust)}/100) grew through protected handover time—knowledge actually moved between them.`;
  }
  if (bond.trust < 42) {
    return state.policy === 'crunch'
      ? `Trust fell to ${Math.round(bond.trust)}/100 while sharing Crunch hours; tension is slowing their handovers.`
      : `Trust dropped to ${Math.round(bond.trust)}/100 after strained handovers—a table conversation can repair it.`;
  }
  if (mediatedLog && bond.trust >= 50) {
    return `Steadied at ${Math.round(bond.trust)}/100 after making time to talk things through at the meeting table.`;
  }
  if (bond.trust >= 70) {
    return `Strong trust (${Math.round(bond.trust)}/100) built over ${Math.round(bond.sharedMinutes)} shared minutes${state.policy === 'craft' ? ' under a Craft pace' : ''}.`;
  }
  if (bond.sharedMinutes >= 60) {
    return `Working steadily together (${Math.round(bond.sharedMinutes)} shared minutes) with ${Math.round(bond.trust)}/100 trust.`;
  }
  return `Still building rhythm together (${Math.round(bond.trust)}/100 trust).`;
}
