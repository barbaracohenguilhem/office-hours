import type {
  StudioAction,
  StudioBrief,
  StudioCareer,
  StudioEngineAPI,
  StudioFurnitureKind,
  StudioProject,
  StudioSession,
  StudioSkill,
  StudioSnapshot,
  StudioStage,
  StudioWorker,
} from './studio-contract';
import './studio-panels.css';
import { renderStatusIndicator } from './a11y-ui';
import { renderKeyboardGuide } from './keyboard-shortcuts';
import { studioStoryActivity, studioStoryCandidateReason } from './studio-stories';

export type StudioPanel =
  'projects' | 'team' | 'market' | 'ledger' | 'help' | 'build' | 'furniture';
export interface StudioPanelOptions {
  onAction: (action: StudioAction) => void;
  onRefresh: () => void;
  onBuild: (kind: StudioFurnitureKind) => void;
  onMove: (id: string) => void;
  onManual: (projectId: string) => void;
  onClose: () => void;
  selectedFurnitureId?: string;
  initialTab?: string;
}

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );
const clamp = (value: number, lo = 0, hi = 100): number =>
  Math.max(lo, Math.min(hi, Number.isFinite(value) ? value : lo));
const number = (value: number): string =>
  Math.round(Number.isFinite(value) ? value : 0).toLocaleString('en-US');
const money = (value: number): string => `${value < 0 ? '−' : ''}$${number(Math.abs(value))}`;
const skillLabel: Record<string, string> = {
  design: 'Design',
  analysis: 'Analysis',
  engineering: 'Engineering',
  people: 'Client relations',
};
const scopeLabels: Record<StudioProject['scope'], string> = {
  lean: 'Lean · essential deliverables',
  full: 'Full · complete brief',
  premium: 'Premium · additional depth',
};
const approachLabels: Record<StudioProject['approach'], string> = {
  value: 'Value · compete on price',
  balanced: 'Balanced · measured promise',
  quality: 'Quality · raise the standard',
};
let panelSerial = 0;
const rememberedTabs = new Map<string, string>();
const viewTabs: Record<string, Record<string, string>> = {
  team: { people: 'People', relationships: 'Relationships', ambitions: 'Ambitions' },
  market: { briefs: 'Available briefs', clients: 'Client book', rivals: 'Rival studios' },
};

/** DOM-only, on-demand studio surfaces. The owner controls modals, pause and all mutations. */
export function renderStudioPanel(
  container: HTMLElement,
  engine: StudioEngineAPI,
  panel: StudioPanel,
  options: StudioPanelOptions,
): () => void {
  const serial = ++panelSerial;
  const abort = new AbortController();
  const bidOptions = new Map<
    string,
    { scope: StudioProject['scope']; approach: StudioProject['approach'] }
  >();
  const assignments = new Map<string, string>();
  const trainingSkills = new Map<string, StudioSkill>();
  const requestedTab = options.initialTab ?? rememberedTabs.get(panel);
  let selectedTab =
    requestedTab && viewTabs[panel]?.[requestedTab]
      ? requestedTab
      : panel === 'team'
        ? 'people'
        : 'briefs';
  if (options.initialTab && viewTabs[panel]?.[options.initialTab])
    rememberedTabs.set(panel, selectedTab);
  let selectedBrief = '';
  let disposed = false;
  const focusAttr = (key: string) => `data-studio-focus="${esc(key)}"`;
  const btn = (label: string, action: string, id = '', cls = '', disabled = false, title = '') =>
    `<button type="button" class="stp-button ${esc(cls)}" data-studio-action="${esc(action)}" data-id="${esc(id)}" ${focusAttr(`${action}:${id}`)} ${disabled ? 'disabled' : ''} ${title ? `title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  const tag = (text: string, tone = '') => `<span class="stp-tag ${esc(tone)}">${esc(text)}</span>`;
  const stat = (label: string, value: string, detail = '') =>
    `<div class="stp-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</div>`;
  const empty = (title: string, copy: string) =>
    `<div class="stp-empty"><strong>${esc(title)}</strong><p>${esc(copy)}</p></div>`;
  const meter = (label: string, value: number, tone = '') =>
    `<div class="stp-meter ${esc(tone)}"><div><span>${esc(label)}</span><b>${number(value)}%</b></div><meter min="0" max="100" value="${clamp(value)}" aria-label="${esc(label)}">${number(value)}%</meter></div>`;
  const assignedNames = (snap: StudioSnapshot, project: StudioProject) =>
    snap.state.workers
      .filter((w) => w.projectId === project.id)
      .map((w) => w.name)
      .join(', ') || 'Nobody assigned';
  const settingsFor = (id: string) => {
    let value = bidOptions.get(id);
    if (!value) {
      value = { scope: 'full', approach: 'balanced' };
      bidOptions.set(id, value);
    }
    return value;
  };
  const selectOptions = (values: Record<string, string>, current: string) =>
    Object.entries(values)
      .map(
        ([value, label]) =>
          `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(label)}</option>`,
      )
      .join('');
  const deadlineText = (project: StudioProject, snap: StudioSnapshot) => {
    const remaining = Math.max(
      0,
      project.deadline - ((snap.state.day - 1) * 480 + snap.state.minute),
    );
    if (remaining >= 480)
      return `${Math.floor(remaining / 480)} workday${remaining >= 960 ? 's' : ''} + ${Math.ceil(remaining % 480)} min left`;
    return `${Math.ceil(remaining)} work minutes left`;
  };

  const now = (snap: StudioSnapshot): number => (snap.state.day - 1) * 480 + snap.state.minute;
  const sessions = (snap: StudioSnapshot): StudioSession[] =>
    snap.state.life.sessions.filter((session) => session.ends > now(snap));
  const workerSession = (
    snap: StudioSnapshot,
    id: string,
  ): (StudioSession & { storyTitle?: string }) | undefined => {
    const session = sessions(snap).find((session) => session.workerIds.includes(id));
    if (session) return session;
    const activity = studioStoryActivity(snap.state, id);
    return activity
      ? {
          id: `story-${id}`,
          kind: 'mediation',
          workerIds: [id],
          starts: now(snap),
          ends: activity.ends,
          storyTitle: activity.title,
        }
      : undefined;
  };
  const sessionLabel = (session: StudioSession): string =>
    session.kind === 'training'
      ? `${skillLabel[session.skill ?? 'design']} training`
      : session.kind === 'mediation'
        ? 'A conversation together'
        : session.kind === 'project-review'
          ? 'Client milestone review'
          : `Checking in with ${session.client ?? 'a client'}`;
  const sessionCopy = (
    snap: StudioSnapshot,
    session: StudioSession & { storyTitle?: string },
  ): string =>
    `${session.storyTitle || sessionLabel(session)} · ${Math.max(0, Math.ceil(session.ends - now(snap)))} min left. ${session.kind === 'project-review' ? 'Participants pause their other work until the milestone signs.' : 'Assignment held; work resumes afterwards.'} Close this panel to let time pass.`;
  const selectedSkill = (worker: StudioWorker): StudioSkill =>
    trainingSkills.get(worker.id) ??
    (Object.entries(worker.skills).sort((a, b) => a[1] - b[1])[0]?.[0] as StudioSkill) ??
    'design';
  const trustLabel = (trust: number): string =>
    trust >= 70
      ? 'Trusted collaborators'
      : trust >= 55
        ? 'Growing rapport'
        : trust >= 40
          ? 'Professional distance'
          : trust >= 25
            ? 'Strained relationship'
            : 'Unresolved friction';
  const pace = (trust: number): number => clamp(1 + (trust - 50) * 0.004, 0.88, 1.1);
  const signedPercent = (value: number): string =>
    `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(1).replace(/\.0$/, '')}%`;
  function collaboration(snap: StudioSnapshot, project: StudioProject): string {
    if (project.status !== 'active') return '';
    const people = snap.state.workers.filter(
      (worker) =>
        worker.projectId === project.id &&
        !worker.onBreak &&
        !workerSession(snap, worker.id) &&
        worker.deskId,
    );
    if (people.length < 2) return '';
    const speeds = people.map((worker) => {
      const colleagues = people.filter((other) => other.id !== worker.id);
      const average =
        colleagues.reduce(
          (sum, other) =>
            sum +
            (snap.state.life.bonds.find(
              (bond) =>
                (bond.a === worker.id && bond.b === other.id) ||
                (bond.a === other.id && bond.b === worker.id),
            )?.trust ?? 50),
          0,
        ) / colleagues.length;
      return pace(average);
    });
    const averagePace = speeds.reduce((sum, value) => sum + value, 0) / speeds.length;
    return `<p class="stp-collaboration">${esc(people.length === 2 ? `${people[0].name} and ${people[1].name}` : `${people.length} colleagues`)}: ${averagePace > 1.01 ? 'mutual trust supports the work' : averagePace < 0.99 ? 'friction slows their collaboration' : 'a steady working relationship'} · ${signedPercent((averagePace - 1) * 100)} average personal pace.</p>`;
  }
  function training(snap: StudioSnapshot, worker: StudioWorker): string {
    const skill = selectedSkill(worker),
      busy = workerSession(snap, worker.id);
    const request = snap.state.careers.find((career) => career.workerId === worker.id)?.request;
    const refresher =
      worker.skills[skill] >= 10 &&
      request?.status === 'promised' &&
      request.kind === 'training' &&
      request.skill === skill;
    const reason = busy
      ? 'Finish the scheduled activity first.'
      : !worker.deskId
        ? 'A workstation is required for training.'
        : snap.state.life.trainingDays[worker.id] === snap.state.day
          ? 'Training already booked for today.'
          : worker.skills[skill] >= 10 && !refresher
            ? 'This skill is already at its maximum.'
            : snap.state.cash < 90
              ? 'Training requires $90.'
              : snap.state.minute + 60 > 480
                ? 'Training needs 60 minutes before closing.'
                : snap.state.phase !== 'playing'
                  ? 'Reopen the studio to schedule training.'
                  : '';
    const selectId = `stp-${serial}-training-${worker.id}`;
    return `<div class="stp-training"><label for="${esc(selectId)}">Develop a skill</label><div class="stp-training-controls"><select id="${esc(selectId)}" data-studio-change="training" data-id="${esc(worker.id)}" ${focusAttr(`training:${worker.id}`)}>${selectOptions(skillLabel, skill)}</select>${btn(refresher ? 'Refresher · $90 / 60 min' : 'Train · $90 / 60 min', 'train', worker.id, '', !!reason, reason || (refresher ? 'A 60-minute workshop fulfills the training promise. The skill remains at its maximum.' : 'Training pauses this worker for 60 minutes and improves the chosen skill by 0.5, up to 10.'))}</div><p class="stp-caption">${esc(reason || (refresher ? 'A paid refresher fulfills the training promise at completion. Skill stays at 10; assignment is held for 60 minutes.' : `+0.5 ${skillLabel[skill].toLowerCase()} when the session finishes, up to 10. Once per person each day. Their assignment is held.`))}</p></div>`;
  }
  function relationships(snap: StudioSnapshot): string {
    const hasTable = snap.state.furniture.some((item) => item.kind === 'meeting');
    const pairs = snap.state.life.bonds.filter(
      (bond) =>
        snap.state.workers.some((worker) => worker.id === bond.a) &&
        snap.state.workers.some((worker) => worker.id === bond.b),
    );
    return `<div class="stp-intro"><span class="stp-kicker">A HISTORY BETWEEN PEOPLE</span><p>Working together changes trust. Shared work under a balanced or craft-first policy builds rapport; crunch strains it. Deliveries and missed promises leave a mark.</p></div>${
      pairs.length
        ? `<div class="stp-stack">${pairs
            .map((bond) => {
              const a = snap.state.workers.find((worker) => worker.id === bond.a)!,
                b = snap.state.workers.find((worker) => worker.id === bond.b)!;
              const busyA = workerSession(snap, a.id),
                busyB = workerSession(snap, b.id);
              const busy = busyA ?? busyB;
              const reason = !hasTable
                ? 'Place a meeting table to bring people together.'
                : busy
                  ? 'One or both colleagues already have a scheduled activity.'
                  : bond.lastSocialDay === snap.state.day
                    ? 'They have already met today.'
                    : snap.state.cash < 60
                      ? 'This conversation requires $60.'
                      : snap.state.minute + 45 > 480
                        ? 'They need 45 minutes before closing.'
                        : snap.state.phase !== 'playing'
                          ? 'Reopen the studio to schedule a conversation.'
                          : '';
              return `<article class="stp-sheet"><div class="stp-row stp-top"><div><span class="stp-kicker">${esc(trustLabel(bond.trust))}</span><h2>${esc(a.name)} &amp; ${esc(b.name)}</h2></div>${tag(`${number(bond.trust)} / 100 trust`, bond.trust < 40 ? 'is-danger' : bond.trust >= 70 ? 'is-good' : '')}</div><p>When working as a pair: <strong>${signedPercent((pace(bond.trust) - 1) * 100)} pace</strong>. ${Math.round(bond.sharedMinutes)} minutes of shared production.</p>${busy ? `<p class="stp-session-note">${esc(sessionCopy(snap, busy))}</p>` : ''}<div class="stp-actions">${btn('Bring them together · $60 / 45 min', 'bond-session', `${a.id}|${b.id}`, '', !!reason, reason || 'A 45-minute conversation increases trust by 15 and morale by 6 each on completion.')}</div><p class="stp-caption">${esc(reason || 'At completion: +15 trust and +6 morale each. Both assignments are held for 45 minutes. Once per pair each day.')}</p></article>`;
            })
            .join('')}</div>`
        : empty(
            'Relationships start with a second person',
            'Hire a colleague to begin a shared history. Trust affects pace only when people actually work on the same project.',
          )
    }<p class="stp-caption">With several colleagues, each person uses their average trust in the others working on the brief. Pace stays between −12% and +10%; quality shifts by at most 3 points.</p>`;
  }
  function clientBook(snap: StudioSnapshot): string {
    const founder = snap.state.workers.find((worker) => worker.founder);
    const busy = founder ? workerSession(snap, founder.id) : undefined;
    return `<div class="stp-intro"><span class="stp-kicker">THE PEOPLE WHO COME BACK</span><p>A finished contract can become a relationship. Trust and client preferences affect future pitches; invitations still need a bid, production and a successful delivery.</p></div>${
      snap.state.life.clients.length
        ? `<div class="stp-stack">${snap.state.life.clients
            .map((client) => {
              const waiting = Math.max(0, 3 - (snap.state.day - client.lastContactDay));
              const reason =
                client.delivered < 1
                  ? 'Complete a successful delivery before arranging a check-in.'
                  : client.trust >= 70
                    ? 'This relationship is established. Further trust comes from keeping promises.'
                    : busy
                      ? 'The founder already has a scheduled activity.'
                      : !founder
                        ? 'A founder is required for this meeting.'
                        : client.lastContactDay > 0 && waiting > 0
                          ? `Check-in available in ${waiting} day${waiting === 1 ? '' : 's'}.`
                          : snap.state.cash < 60
                            ? 'A check-in requires $60.'
                            : snap.state.minute + 30 > 480
                              ? 'A check-in needs 30 minutes before closing.'
                              : snap.state.phase !== 'playing'
                                ? 'Reopen the studio to schedule a check-in.'
                                : '';
              const session = sessions(snap).find(
                (item) => item.kind === 'client-care' && item.client === client.name,
              );
              return `<article class="stp-sheet"><div class="stp-row stp-top"><div><span class="stp-kicker">${client.preference === 'value' ? 'Values a sensible price' : client.preference === 'quality' ? 'Values a high standard' : 'Values a lasting partnership'}</span><h2>${esc(client.name)}</h2></div>${tag(`${number(client.trust)} / 100 trust`, client.trust >= 56 ? 'is-good' : client.trust < 40 ? 'is-danger' : '')}</div><p class="stp-client-record"><strong>${client.delivered}</strong> successful ${client.delivered === 1 ? 'delivery' : 'deliveries'} · <strong>${client.lost}</strong> missed ${client.lost === 1 ? 'promise' : 'promises'}. ${client.lastDeliveryDay > 0 ? `Last accepted work: day ${client.lastDeliveryDay}.` : 'No accepted work yet.'}</p><p class="stp-caption">${client.delivered > 0 && client.trust >= 56 ? 'Eligible for repeat invitations.' : 'Repeat invitations unlock after an accepted delivery and 56 trust.'} Invitations arrive at most once every three days.${client.invitationDay > 0 ? ` Last invitation: day ${client.invitationDay}.` : ''}</p>${session ? `<p class="stp-session-note">${esc(sessionCopy(snap, session))}</p>` : ''}<div class="stp-actions">${btn('Check in · $60 / 30 min', 'client-care', client.name, '', !!reason, reason || 'The founder spends 30 minutes with this client. Trust rises by 6 at completion, up to 70.')}</div><p class="stp-caption">${esc(reason || '+6 trust at completion, up to 70. The founder pauses their assignment for 30 minutes. Once every three days per client.')}</p></article>`;
            })
            .join('')}</div>`
        : empty(
            'Your client book is waiting',
            'Meet your first client through a brief. Their record follows the promises you keep and the ones you miss.',
          )
    }`;
  }
  function rivals(snap: StudioSnapshot): string {
    return `<div class="stp-intro"><span class="stp-kicker">OTHER NAMES ON THE SHORTLIST</span><p>Other studios have specialties and momentum of their own. Compare their position in each live bid before committing your people.</p></div>${snap.state.life.rivals.length ? `<div class="stp-stack">${snap.state.life.rivals.map((rival) => `<article class="stp-sheet"><span class="stp-kicker">${esc(skillLabel[rival.specialty])} specialist</span><h2>${esc(rival.name)}</h2><div class="stp-stats stp-stats-three">${stat('Momentum', `${rival.momentum >= 0 ? '+' : ''}${number(rival.momentum)}`)}${stat('Bids won', number(rival.won))}${stat('Bids lost', number(rival.lost))}</div><p class="stp-rival-move">${esc(rival.lastMove || 'Watching the market for their next opportunity.')}</p></article>`).join('')}</div>` : empty('The market is taking shape', 'Rival studios appear alongside available client briefs.')}`;
  }

  const stageQuality = (stage: StudioStage): number =>
    stage.qualityWeight > 0 ? stage.qualitySum / stage.qualityWeight : 0;
  const currentStage = (project: StudioProject): StudioStage | undefined =>
    project.production?.stages.find((stage) => stage.status !== 'signed');
  const isProducing = (project: StudioProject): boolean =>
    !project.production ||
    (project.production.change?.status !== 'pending' &&
      currentStage(project)?.status === 'working');
  function productionProject(snap: StudioSnapshot, project: StudioProject): string {
    const production = project.production!,
      stage = currentStage(project);
    const founder = snap.state.workers.find((worker) => worker.founder);
    const founderBusy = founder ? workerSession(snap, founder.id) : undefined;
    const reviewSession = sessions(snap).find(
      (session) => session.kind === 'project-review' && session.projectId === project.id,
    );
    const change = production.change?.status === 'pending' ? production.change : null;
    const remaining = Math.max(0, project.fee - production.paid);
    const signed = production.stages.filter((item) => item.status === 'signed').length;
    const ready = project.status === 'review' && signed === production.stages.length;
    const active = project.status === 'active',
      playing = snap.state.phase === 'playing';
    const negotiated = snap.state.logs.some((log) => log.id === `negotiated-${project.id}`);
    const quality = stage ? stageQuality(stage) : 0;
    const reviewReason = !playing
      ? 'Reopen the studio to arrange the review.'
      : change
        ? 'Resolve the client’s scope request before scheduling a review.'
        : reviewSession
          ? 'The client review is already taking place.'
          : stage?.status !== 'approval'
            ? 'Finish the current milestone first.'
            : quality + 1e-6 < (stage?.requiredQuality ?? 0)
              ? 'The milestone is below its quality promise. Revise it or agree a smaller promise.'
              : !snap.state.furniture.some((item) => item.kind === 'meeting')
                ? 'Place a meeting table for client reviews.'
                : !founder
                  ? 'The founder is required for the review.'
                  : founderBusy
                    ? 'The founder must finish their scheduled activity first.'
                    : snap.state.minute + 30 > 480
                      ? 'A review needs 30 minutes before closing.'
                      : now(snap) + 30 >= project.deadline
                        ? 'A review needs 30 minutes before the contract deadline.'
                        : '';
    const stageEditBlocked =
      !playing || !active || stage?.status !== 'approval' || !!reviewSession || !!change;
    const extraWork = stage ? Math.max(12, Math.ceil(stage.workTotal * 0.25)) : 0;
    const concession = stage ? Math.max(45, stage.requiredQuality - 8) : 0;
    const feeCut = Math.round(remaining * 0.08);
    const manualReason = !playing
      ? 'Reopen the studio to contribute.'
      : change
        ? 'Resolve the scope request before resuming production.'
        : !stage || stage.status !== 'working'
          ? 'Work is held for client approval. Revise this milestone if it needs more attention.'
          : !founder
            ? 'The founder is required for hands-on work.'
            : founderBusy
              ? 'The founder must finish their scheduled activity first.'
              : project.manualDay === snap.state.day
                ? 'You already contributed to this commission today.'
                : snap.state.minute > 420 || project.deadline <= now(snap) + 60
                  ? 'You need 60 office minutes before closing and the deadline.'
                  : '';
    return `<article class="stp-sheet stp-production"><div class="stp-row stp-top"><div><span class="stp-kicker">${esc(project.brief.client)} · FLAGSHIP COMMISSION</span><h2>${esc(project.brief.title)}</h2></div>${tag(ready ? 'Ready to deliver' : change ? 'Client decision needed' : reviewSession ? 'Review in progress' : stage?.status === 'approval' ? 'Milestone awaiting approval' : 'In production', ready || change || stage?.status === 'approval' ? 'is-citrus' : '')}</div><p class="stp-description">${esc(project.brief.description)}</p>
      <div class="stp-invoice-strip"><div><span>Contract total</span><strong>${money(project.fee)}</strong></div><div><span>Already earned</span><strong>${money(production.paid)}</strong></div><div><span>Still to earn</span><strong>${money(remaining)}</strong></div></div><p class="stp-caption"><strong>${esc(deadlineText(project, snap))}</strong> · ${signed} / ${production.stages.length} milestones signed. ${esc(project.scope)} scope · ${esc(project.approach)} approach.</p>
      <ol class="stp-production-board" aria-label="Commission milestones">${production.stages
        .map((item, index) => {
          const q = stageQuality(item),
            selected = item === stage;
          const stateLabel =
            item.status === 'signed'
              ? 'Client signed'
              : item.status === 'locked'
                ? 'Waiting its turn'
                : item.status === 'approval'
                  ? 'Approval needed'
                  : 'Working';
          return `<li class="stp-stage is-${item.status}${selected ? ' is-current' : ''}"><div class="stp-stage-head"><span class="stp-stage-number" aria-hidden="true">0${index + 1}</span>${tag(stateLabel, item.status === 'signed' ? 'is-good' : selected ? 'is-citrus' : '')}</div><h3>${esc(item.title)}</h3><p class="stp-stage-skill">${esc(skillLabel[item.skill])}</p><p class="stp-stage-description">${esc(item.description)}</p>${meter(`${item.title} work`, (item.workDone / Math.max(1, item.workTotal)) * 100, item.status === 'signed' ? 'is-citrus' : '')}<div class="stp-stage-quality"><span>Quality / promise</span><strong class="${q >= item.requiredQuality ? 'stp-good' : 'stp-warn'}">${item.qualityWeight ? q.toFixed(1) : '—'} / ${number(item.requiredQuality)}</strong></div><p class="stp-caption">${number(item.workDone)} / ${number(item.workTotal)} work · ${item.revisions} / 3 revisions${item.conceded ? ' · Promise reduced' : ''}</p><p class="stp-stage-payment">${index === 0 ? '20% on sign-off' : index === 1 ? '30% on sign-off' : 'Remaining fee on delivery'}</p></li>`;
        })
        .join('')}</ol>
      ${change ? `<section class="stp-scope-request" aria-label="Client scope request"><span class="stp-kicker">A NEW REQUEST FROM ${esc(project.brief.client)}</span><h3>${esc(change.title)}</h3><p>${esc(change.body)}</p><p class="stp-caption">Production is on hold until you decide. The extra work belongs to the production milestone.</p><div class="stp-scope-choices"><div><h3>Price the extra work</h3><p>+${money(change.fee)} to the contract · +${number(change.work)} work · +120 minutes to the deadline.</p>${btn('Agree a paid change', 'scope-paid', project.id, 'is-primary', !playing)}</div><div><h3>Protect the agreement</h3><p>Keep the original fee, workload and deadline. Client trust −3.</p>${btn('Keep the original scope', 'scope-protect', project.id, '', !playing)}</div><div><h3>Make room for a favor</h3><p>+${number(change.work)} work, with no extra fee or time. Client trust +5.</p>${btn('Absorb the extra work', 'scope-absorb', project.id, '', !playing)}</div></div></section>` : ''}
      ${reviewSession ? `<p class="stp-session-note">${esc(sessionCopy(snap, reviewSession))} ${production.stages.indexOf(stage!) < 2 ? 'The milestone signs and its invoice is earned only when the review finishes.' : 'The last milestone signs when the review finishes. Final delivery then earns the unpaid balance.'}</p>` : ''}
      ${stage?.status === 'approval' && !change ? `<div class="stp-checkpoint"><h3>${esc(stage.title)} is ready for your decision</h3><p>Production pauses here. A 30-minute meeting with the founder signs this milestone ${production.stages.indexOf(stage) < production.stages.length - 1 ? 'and opens the next' : 'so you can deliver and collect the balance'}. ${quality + 1e-6 < stage.requiredQuality ? 'The current quality is below your promise. Revise the work or agree a smaller promise before the meeting.' : 'The quality meets your promise.'}</p><div class="stp-actions">${btn('Review with client · 30 min', 'stage-review', project.id, 'is-primary', !!reviewReason, reviewReason || 'The founder pauses other work during the client review.')}${btn(`Revise · +${extraWork} work`, 'stage-revise', project.id, '', stageEditBlocked || stage.revisions >= 3, 'Up to three revisions per milestone. Previous quality carries 45% weight.')}${btn(stage.conceded ? 'Promise already reduced' : `Reduce promise to ${number(concession)} · −${money(feeCut)}`, 'stage-concede', project.id, '', stageEditBlocked || stage.conceded || stage.requiredQuality <= 45, 'Once per milestone. −8 quality required, with a floor of 45; lose 8% of the remaining contract fee and 4 client trust.')}</div>${reviewReason ? `<p class="stp-caption">${esc(reviewReason)}</p>` : ''}<p class="stp-caption">Revision keeps 45% of the previous quality weight and opens new work. A reduced promise costs 4 client trust and 8% of the unpaid fee.</p></div>` : ''}
      <p class="stp-caption"><strong>Assigned to this commission:</strong> ${esc(assignedNames(snap, project))}. ${stage?.status === 'working' && !change ? `Their work now develops ${esc(skillLabel[stage.skill].toLowerCase())}.` : 'Assignments are held while the client decision is pending; your people can be reassigned in People.'}</p>${isProducing(project) ? collaboration(snap, project) : ''}<div class="stp-actions">${ready ? btn(`Deliver · collect ${money(remaining)}`, 'deliver', project.id, 'is-primary', !playing) : ''}${active && stage?.status === 'working' ? btn('Work on this milestone · 60 min', 'manual', project.id, '', !!manualReason, manualReason || '60 office minutes. Founder fatigue +10. Once per commission each day.') : ''}${btn(negotiated ? 'Extension already used' : 'Extend · −10% unpaid fee, −2 reputation', 'negotiate', project.id, '', negotiated || !playing, 'One extra working day, 10% less unpaid fee, −2 reputation and −3 client trust.')}</div>${manualReason && active && !reviewSession ? `<p class="stp-caption">${esc(manualReason)}</p>` : ''}${ready ? '<p class="stp-caption">All three milestones are signed. Deliver once to collect the unpaid balance and record the completed client relationship.</p>' : ''}
    </article>`;
  }

  function ambitions(snap: StudioSnapshot): string {
    const people = snap.state.workers
      .map((worker) => ({
        worker,
        career: snap.state.careers.find((item) => item.workerId === worker.id),
      }))
      .filter((pair): pair is { worker: StudioWorker; career: StudioCareer } => !!pair.career);
    return `<div class="stp-intro"><span class="stp-kicker">THEIR CAREERS, TOO</span><p>People have a direction of their own. Give them work in their specialty, listen when they ask for something, and make room in the schedule for the promises you keep.</p></div>${
      people.length
        ? `<div class="stp-stack">${people
            .map(({ worker, career }) => {
              const request = career.request,
                work = career.work[career.skill] ?? 0;
              const raise = Math.ceil(worker.salary * 0.15);
              const metric = request
                ? request.kind === 'training'
                  ? career.training
                  : request.kind === 'rest'
                    ? career.rest
                    : (career.work[request.skill] ?? 0)
                : 0;
              const progress = request ? Math.max(0, metric - request.baseline) : 0;
              const required = request ? Math.max(1, request.target - request.baseline) : 1;
              const unit =
                request?.kind === 'training'
                  ? 'completed specialty sessions'
                  : request?.kind === 'rest'
                    ? 'minutes on a break'
                    : 'specialty work';
              const requestActive = request?.status === 'open' || request?.status === 'promised';
              const due = request ? Math.max(0, request.dueDay - snap.state.day) : 0;
              const canRespond = request?.status === 'open' && snap.state.phase === 'playing';
              const statusLabel =
                request?.status === 'promised'
                  ? 'Promise in progress'
                  : request?.status === 'kept'
                    ? 'Promise kept'
                    : request?.status === 'broken'
                      ? 'Promise broken'
                      : request?.status === 'raised'
                        ? 'Pay increased'
                        : request?.status === 'declined'
                          ? 'Request declined'
                          : 'Waiting for your answer';
              return `<article class="stp-sheet stp-career"><div class="stp-row stp-top"><div><span class="stp-kicker">${esc(worker.name)} · ${esc(skillLabel[career.skill])}</span><h2>${esc(career.ambition)}</h2></div>${tag(career.completedDay ? `Achieved on day ${career.completedDay}` : 'Personal ambition', career.completedDay ? 'is-good' : '')}</div><p>${esc(career.description)}</p><div class="stp-ambition-progress"><div><strong>${number(Math.min(work, career.target))} / ${number(career.target)} specialty work</strong><span>${career.completedDay ? 'Milestone earned' : 'Production with a purpose'}</span></div><meter min="0" max="${Math.max(1, career.target)}" value="${clamp(work, 0, Math.max(1, career.target))}" aria-label="${esc(worker.name)}’s career progress">${number(work)} of ${number(career.target)}</meter></div><p class="stp-caption">${career.completedDay ? 'The one-time reward is already earned.' : 'Reaching this ambition earns +8 morale and +0.25 specialty skill once.'} Training, rest and specialty work are remembered across days.</p>
      ${request ? `<section class="stp-staff-request"><div class="stp-row stp-top"><div><span class="stp-kicker">${request.kind === 'training' ? 'A chance to learn' : request.kind === 'rest' ? 'A sustainable week' : 'Work with ownership'}</span><h3>${esc(request.title)}</h3></div>${tag(statusLabel, request.status === 'kept' || request.status === 'raised' ? 'is-good' : request.status === 'broken' ? 'is-danger' : requestActive ? 'is-citrus' : '')}</div><p>${esc(request.body)}</p>${requestActive ? `<p class="stp-request-deadline">By closing on day ${request.dueDay}${due === 0 ? ' · Today' : ` · ${due} day${due === 1 ? '' : 's'} away`}</p>` : ''}${request.status === 'promised' ? `<div class="stp-promise-progress"><div><span>${esc(unit)}</span><strong>${number(Math.min(progress, required))} / ${number(required)}</strong></div><meter min="0" max="${required}" value="${clamp(progress, 0, required)}" aria-label="${esc(worker.name)}’s promise progress">${number(progress)} of ${number(required)}</meter></div><p class="stp-caption">${request.kind === 'training' ? `Complete training in ${esc(skillLabel[request.skill].toLowerCase())}. Each training costs $90 and reserves 60 minutes.` : request.kind === 'rest' ? 'Use Take a break in People. Only actual break minutes count.' : `Assign ${esc(worker.name)} to work in ${esc(skillLabel[request.skill].toLowerCase())}. Actual production counts toward this promise.`} Completion: +10 morale. An unmet promise at the deadline: −14 morale.</p>` : ''}${request.status === 'open' ? `<div class="stp-request-options"><div><strong>Make the promise</strong><p>+2 morale now. Complete the requested ${request.kind === 'training' ? esc(skillLabel[request.skill].toLowerCase()) + ' training' : request.kind === 'rest' ? '90 minutes of rest' : '30 specialty work'} before the deadline for +10 morale; missing it costs 14 morale.</p>${btn('Make this promise', 'request-promise', worker.id, 'is-primary', !canRespond)}</div>${!worker.founder ? `<div><strong>Offer a lasting raise</strong><p>Daily wage ${money(worker.salary)} → ${money(worker.salary + raise)}. +${money(raise)} every working day; +10 morale. Resolves this request.</p>${btn(`Raise pay · +${money(raise)} / day`, 'request-raise', worker.id, '', !canRespond)}</div>` : ''}<div><strong>Be honest about capacity</strong><p>Decline now for −5 morale. An unanswered request costs 8 morale at its deadline.</p>${btn('Decline this request', 'request-decline', worker.id, '', !canRespond)}</div></div>` : ''}</section>` : `<p class="stp-caption">No request is waiting. ${worker.founder ? 'Your own contributions advance this ambition.' : `${esc(worker.name)} will speak up as their time with the studio unfolds.`}</p>`}</article>`;
            })
            .join('')}</div>`
        : empty(
            'A career starts with a person',
            'Hire a colleague and give them real work. Their ambition and requests will appear here.',
          )
    }`;
  }

  function projects(snap: StudioSnapshot): string {
    const active = snap.state.projects.filter(
      (p) => p.status === 'active' || p.status === 'review',
    );
    const closed = snap.state.projects
      .filter((p) => p.status === 'delivered' || p.status === 'lost')
      .slice(-5)
      .reverse();
    return `<div class="stp-intro"><span class="stp-kicker">DELIVERY FLOOR</span><p>Your team works as the clock moves. Match people to a brief, watch the quality, and decide when the work is ready to leave the studio.</p></div>
      ${
        active.length
          ? `<div class="stp-stack">${active
              .map((project) => {
                if (project.production) return productionProject(snap, project);
                const progress = clamp((project.workDone / Math.max(1, project.workTotal)) * 100);
                const quality =
                  project.qualityWeight > 0 ? project.qualitySum / project.qualityWeight : 0;
                const ready = project.status === 'review';
                const founder = snap.state.workers.find((w) => w.founder);
                const negotiated = snap.state.logs.some(
                  (log) => log.id === `negotiated-${project.id}`,
                );
                const founderBusy = founder ? workerSession(snap, founder.id) : undefined;
                const manualBlocked =
                  ready ||
                  !founder ||
                  !!founderBusy ||
                  project.manualDay === snap.state.day ||
                  snap.state.minute > 420 ||
                  project.deadline <= (snap.state.day - 1) * 480 + snap.state.minute + 60;
                const manualReason = founderBusy
                  ? 'The founder must finish their scheduled activity first.'
                  : ready
                    ? 'Hands-on work is available while a project is in production.'
                    : project.manualDay === snap.state.day
                      ? 'You already contributed to this brief today.'
                      : manualBlocked
                        ? 'You need 60 office minutes before closing and the deadline.'
                        : '60 office minutes. Founder fatigue +10. One session per project per day.';
                return `<article class="stp-sheet"><div class="stp-row stp-top"><div><span class="stp-kicker">${esc(project.brief.client)} · ${esc(skillLabel[project.brief.skill])}</span><h2>${esc(project.brief.title)}</h2></div>${tag(ready ? 'Ready for review' : 'In production', ready ? 'is-citrus' : '')}</div>
          <p class="stp-description">${esc(project.brief.description)}</p>
          <div class="stp-stats stp-stats-three">${stat('Contract value', money(project.fee))}${stat('Quality needed', `${number(project.requiredQuality)} / 100`)}${stat('Deadline', deadlineText(project, snap))}</div>
          ${meter('Work completed', progress, ready ? 'is-citrus' : '')}
          <div class="stp-project-quality"><span>Current work quality</span><strong class="${quality >= project.requiredQuality ? 'stp-good' : 'stp-warn'}">${project.qualityWeight ? `${quality.toFixed(1)} / 100` : 'Waiting for work'}</strong></div>
          <p class="stp-caption"><strong>On this brief:</strong> ${esc(assignedNames(snap, project))}. ${esc(project.scope)} scope · ${esc(project.approach)} approach.</p>
          ${collaboration(snap, project)}<div class="stp-actions">${ready ? btn('Deliver to client', 'deliver', project.id, 'is-primary', quality + 1e-6 < project.requiredQuality, quality < project.requiredQuality ? 'Improve quality through rework before delivering.' : 'Approve this work and collect the fee.') : ''}${ready ? btn(`Revise · +${Math.max(20, Math.ceil(project.brief.work * 0.3))} work`, 'rework', project.id, '', project.rework >= 3, 'Up to three rounds. Previous quality carries 45% weight.') : ''}${btn(negotiated ? 'Extension already used' : 'Extend · −10% fee, −2 reputation', 'negotiate', project.id, '', negotiated)}${!ready ? btn('Work on it yourself · 60 min', 'manual', project.id, '', manualBlocked, manualReason) : ''}</div>
          <p class="stp-caption">${ready ? 'A completed brief still needs your approval. Check quality before you deliver.' : 'Use People to assign a worker. Each person needs their own desk.'}${!ready ? ` ${esc(manualReason)}` : ''}${ready && quality < project.requiredQuality ? ' Quality is below your promise. Choose rework and assign a stronger or better-rested specialist.' : ''}${ready && project.rework >= 3 ? ' All three review rounds have been used.' : ''}</p>
        </article>`;
              })
              .join('')}</div>`
          : empty(
              'No work in production',
              'Open Clients to compete for a client brief. Winning a contract creates work for your team.',
            )
      }
      ${closed.length ? `<section class="stp-section"><h2>Recent deliveries</h2><div class="stp-history">${closed.map((project) => `<div><span><strong>${esc(project.brief.title)}</strong><small>${esc(project.brief.client)}</small></span>${tag(project.status === 'delivered' ? 'Delivered' : 'Lost', project.status === 'delivered' ? 'is-good' : 'is-danger')}</div>`).join('')}</div></section>` : ''}`;
  }

  function workerSkills(worker: StudioWorker): string {
    return `<div class="stp-skills">${Object.entries(worker.skills)
      .map(
        ([skill, value]) =>
          `<span>${esc(skillLabel[skill])}<b>${Number.isInteger(value) ? number(value) : value.toFixed(1)} / 10</b></span>`,
      )
      .join('')}</div>`;
  }
  function team(snap: StudioSnapshot): string {
    if (selectedTab === 'relationships') return relationships(snap);
    if (selectedTab === 'ambitions') return ambitions(snap);
    const active = snap.state.projects.filter((p) => p.status === 'active');
    const deskCount = snap.state.furniture.filter((f) => f.kind === 'desk').length;
    return `<div class="stp-intro"><span class="stp-kicker">PEOPLE, NOT CAPACITY</span><p>Every person brings a specialty, a wage and a limit. Desks make work possible; rest keeps that work sustainable.</p></div>
      <div class="stp-stats stp-stats-three">${stat('People', `${snap.state.workers.length}`)}${stat('Desks', `${deskCount}`, `${snap.state.workers.filter((w) => w.deskId).length} allocated`)}${stat('Daily wages', money(snap.state.workers.reduce((sum, w) => sum + w.salary, 0)))}</div>
      <section class="stp-section"><h2>Working agreement</h2><div class="stp-policy" role="group" aria-label="Studio work policy">${(['balanced', 'craft', 'crunch'] as const).map((policy) => `<button type="button" data-studio-action="policy" data-id="${policy}" ${focusAttr(`policy:${policy}`)} aria-pressed="${snap.state.policy === policy}" class="stp-choice"><strong>${policy === 'balanced' ? 'Balanced' : policy === 'craft' ? 'Craft first' : 'Crunch'}</strong><span>${policy === 'balanced' ? 'A steady working pace.' : policy === 'craft' ? '20% slower · +8 quality · +4 overnight morale.' : '32% faster · −8 quality · −8 overnight morale.'}</span></button>`).join('')}</div></section>
      <section class="stp-section"><h2>Your team</h2><div class="stp-stack">${snap.state.workers
        .map((worker) => {
          const project = snap.state.projects.find((p) => p.id === worker.projectId);
          const selected =
            assignments.get(worker.id) ??
            (project?.status === 'active' ? worker.projectId : '') ??
            '';
          const selectId = `stp-${serial}-assignment-${worker.id}`;
          const scheduled = workerSession(snap, worker.id);
          return `<article class="stp-sheet stp-worker"><div class="stp-row stp-top"><div><span class="stp-kicker">${esc(worker.role)}${worker.founder ? ' · FOUNDER' : ''}</span><h2>${esc(worker.name)}</h2><p class="stp-caption">${esc(worker.trait)}</p></div>${tag(scheduled ? 'Scheduled activity' : worker.onBreak ? 'On a break' : !worker.deskId ? 'Needs a desk' : project?.status === 'review' ? 'Awaiting your review' : project?.production && !isProducing(project) ? 'Waiting for client decision' : worker.projectId ? 'Assigned' : 'Available', worker.onBreak ? 'is-citrus' : !worker.deskId ? 'is-danger' : '')}</div>
          ${scheduled ? `<p class="stp-session-note">${esc(sessionCopy(snap, scheduled))}</p>` : ''}${workerSkills(worker)}<div class="stp-worker-wellbeing">${meter('Morale', worker.morale, worker.morale < 35 ? 'is-danger' : '')}${meter('Fatigue', worker.fatigue, worker.fatigue > 65 ? 'is-danger' : '')}</div>
          <p class="stp-caption">${worker.founder ? 'Founder' : `${money(worker.salary)} per day`} · ${worker.deskId ? 'Has a workstation' : 'Place a desk before assigning work'}${worker.warningDays ? ` · ${worker.warningDays} warning day${worker.warningDays === 1 ? '' : 's'}` : ''}</p>
          <div class="stp-assignment"><label for="${esc(selectId)}">Assignment</label><div><select id="${esc(selectId)}" data-studio-change="assignment" data-id="${esc(worker.id)}" ${focusAttr(`assignment:${worker.id}`)} ${!worker.deskId || scheduled ? 'disabled' : ''}><option value="">Unassigned</option>${active.map((p) => `<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${esc(p.brief.title)}${p.production ? ` · ${esc(currentStage(p)?.title ?? 'Awaiting delivery')}${!isProducing(p) ? ' (on hold)' : ''}` : ''}</option>`).join('')}</select>${btn('Assign', 'assign', worker.id, '', !worker.deskId || !!scheduled)}</div></div>
          <div class="stp-actions">${btn(worker.onBreak ? 'Return to work' : 'Take a break', 'break', worker.id, '', !!scheduled)}${!worker.founder ? btn(`Dismiss · ${money(worker.salary)} severance`, 'dismiss', worker.id, 'is-text-danger', snap.state.cash < worker.salary || !!scheduled, 'One daily wage is paid immediately. Other team members lose 4 morale.') : ''}</div>${!worker.founder ? '<p class="stp-caption">Dismissal pays one daily wage and costs the remaining team 4 morale.</p>' : ''}${training(snap, worker)}
        </article>`;
        })
        .join('')}</div></section>
      <section class="stp-section"><div class="stp-row"><h2>Available to hire</h2><span class="stp-caption">Hiring fees are paid immediately</span></div>${
        snap.candidates.length
          ? `<div class="stp-candidate-grid">${snap.candidates
              .map((worker) => {
                const unavailable = studioStoryCandidateReason(snap.state, worker.id);
                return `<article class="stp-sheet"><span class="stp-kicker">${esc(worker.role)}</span><h2>${esc(worker.name)}</h2><p class="stp-caption">${esc(worker.trait)}</p>${workerSkills(worker)}<div class="stp-stats">${stat('Hiring fee', money(worker.hireFee))}${stat('Daily wage', money(worker.salary))}</div>${btn(`Hire ${worker.name}`, 'hire', worker.id, 'is-primary', !!unavailable || snap.state.cash < worker.hireFee || deskCount <= snap.state.workers.length)}<p class="stp-caption">${esc(unavailable || (snap.state.cash < worker.hireFee ? 'The hiring fee exceeds your available cash.' : deskCount <= snap.state.workers.length ? 'Build a workstation before hiring.' : 'A workspace is available.'))}</p></article>`;
              })
              .join('')}</div>`
          : empty('No candidates available', 'Check back as the studio develops.')
      }</section>`;
  }

  function market(snap: StudioSnapshot): string {
    if (selectedTab === 'clients') return clientBook(snap);
    if (selectedTab === 'rivals') return rivals(snap);
    if (!snap.state.briefs.some((brief) => brief.id === selectedBrief))
      selectedBrief = snap.state.briefs[0]?.id ?? '';
    const brief = snap.state.briefs.find((item) => item.id === selectedBrief);
    const detail = (item: StudioBrief): string => {
      const settings = settingsFor(item.id);
      const preview = engine.previewBid(item.id, settings.scope, settings.approach);
      const missing = item.requirements.filter(
        (kind) => !snap.state.furniture.some((f) => f.kind === kind),
      );
      const closed = item.closes <= (snap.state.day - 1) * 480 + snap.state.minute;
      const full = snap.activeProjects.length >= 3;
      const flagshipLocked = !!item.flagship && snap.state.delivered < 2;
      const unavailable = closed || full || missing.length > 0 || flagshipLocked;
      const bidLoses = preview && !preview.wins && !unavailable;
      const client = snap.state.life.clients.find((client) => client.name === item.client);
      return `<article class="stp-sheet stp-bid"><span class="stp-kicker">${esc(item.client)} · ${esc(skillLabel[item.skill])}</span><h2>${esc(item.title)}</h2>${item.returning ? tag('Returning client invitation', 'is-citrus') : ''}${item.flagship ? tag('Three-stage flagship', 'is-citrus') : ''}<p class="stp-description">${esc(item.description)}</p>
        ${client ? `<p class="stp-caption"><strong>Client relationship:</strong> ${number(client.trust)} trust · ${client.delivered} accepted ${client.delivered === 1 ? 'delivery' : 'deliveries'} · prefers ${esc(client.preference === 'partnership' ? 'a lasting partnership' : client.preference === 'value' ? 'sensible pricing' : 'quality')}. The pitch comparison includes applicable relationship and preference effects.</p>` : ''}<p class="stp-caption">Bids close in ${Math.max(0, Math.ceil(item.closes - ((snap.state.day - 1) * 480 + snap.state.minute)))} work minutes · ${snap.activeProjects.length} / 3 project slots used.</p>
        <div class="stp-requirements"><strong>Equipment required</strong><span>${item.requirements.length ? item.requirements.map((kind) => tag(snap.catalog.find((c) => c.kind === kind)?.name ?? kind, missing.includes(kind) ? 'is-danger' : 'is-good')).join('') : esc('Any equipped workstation')}</span></div>
        ${item.flagship ? `<div class="stp-flagship-preview"><h3>One commission. Three different jobs.</h3><ol><li><strong>01 · Discover</strong><span>Analysis · 20% of the work</span></li><li><strong>02 · Produce</strong><span>${esc(skillLabel[item.skill])} · 60% of the work</span></li><li><strong>03 · Handoff</strong><span>Client relations · 20% of the work</span></li></ol><p>Each milestone has its own quality gate and a 30-minute client review at a meeting table. The first two sign-offs pay 20% and 30%; the remaining 50% is earned on final delivery. Base deadline: ${item.deadlineDays} working days. Scope and pitch can change the terms shown below.</p></div>` : ''}
        <div class="stp-bid-controls"><label>Scope<select data-studio-change="scope" data-id="${esc(item.id)}" ${focusAttr(`scope:${item.id}`)}>${selectOptions(scopeLabels, settings.scope)}</select></label><label>Pitch approach<select data-studio-change="approach" data-id="${esc(item.id)}" ${focusAttr(`approach:${item.id}`)}>${selectOptions(approachLabels, settings.approach)}</select></label></div>
        ${preview ? `<div class="stp-bid-preview" aria-live="polite" aria-atomic="true"><div class="stp-stats stp-stats-four">${stat('Client fee', money(preview.fee))}${stat('Work required', number(preview.work))}${stat('Quality promise', `${number(preview.quality)} / 100`)}${stat('Delivery window', `${preview.deadlineDays} days`)}</div><div class="stp-rival"><div><span>Your pitch</span><strong>${number(preview.score)}</strong></div><span>vs</span><div><span>${esc(item.rival)}</span><strong>${number(preview.rivalScore)}</strong></div>${tag(unavailable ? 'Cannot bid yet' : preview.wins ? 'Competitive bid' : 'Rival has the edge', preview.wins ? 'is-good' : 'is-danger')}</div><p>${esc(preview.reason)}</p></div>` : empty('This brief is no longer available', 'Refresh the market to see the latest opportunities.')}
        ${missing.length ? `<p class="stp-warning">Missing equipment: ${esc(missing.map((kind) => snap.catalog.find((c) => c.kind === kind)?.name ?? kind).join(', '))}. Build it before bidding.</p>` : ''}
        ${flagshipLocked ? '<p class="stp-warning">Deliver two smaller commissions before pitching a flagship. This brief stays visible so you can prepare your team and equipment.</p>' : ''}
        ${full ? '<p class="stp-warning">All three project slots are occupied. Deliver existing work before taking another contract.</p>' : ''}${closed ? '<p class="stp-warning">Bidding has closed for this brief.</p>' : ''}
        ${bidLoses ? '<p class="stp-warning">This pitch is expected to lose. The brief goes to your rival, no contract is created, and reputation falls by 1.</p>' : ''}
        <div class="stp-actions">${btn(preview?.wins ? 'Submit your bid' : 'Submit this bid anyway', 'bid', item.id, preview?.wins ? 'is-primary' : '', !preview || unavailable)}</div>
        <p class="stp-caption">A winning bid commits you to the displayed fee, workload, quality and deadline. Check your team and cash before making that promise.</p></article>`;
    };
    return `<div class="stp-intro"><span class="stp-kicker">WIN THE RIGHT WORK</span><p>Choose the promise you can keep. Scope and pitch approach change the actual contract, and each brief has a competing studio.</p></div>
      ${brief ? `<div class="stp-market"><nav class="stp-brief-list" aria-label="Available client briefs">${snap.state.briefs.map((item) => `<button type="button" class="stp-brief ${item.id === selectedBrief ? 'is-selected' : ''}" data-studio-action="select-brief" data-id="${esc(item.id)}" ${focusAttr(`select-brief:${item.id}`)} aria-pressed="${item.id === selectedBrief}"><span>${esc(item.client)}</span><strong>${esc(item.title)}</strong><small>${item.flagship ? 'Three-stage flagship · ' : item.returning ? 'Returning invitation · ' : ''}${esc(skillLabel[item.skill])} · base ${money(item.fee)}</small></button>`).join('')}</nav>${detail(brief)}</div>` : empty('The board is clear', 'New briefs arrive as working days pass. Finish your current commitments and keep enough cash for tomorrow.')}`;
  }

  function ledger(snap: StudioSnapshot): string {
    const state = snap.state;
    const expandCost = state.expansion === 0 ? 700 : 1400;
    const expandNeeds = state.expansion === 0 ? 2 : 6;
    const expansionAvailable =
      state.expansion < 2 && state.cash >= expandCost && state.delivered >= expandNeeds;
    const goalRow = (label: string, value: number, target: number, currency = false) =>
      `<div class="stp-goal"><div><span>${esc(label)}</span><strong>${currency ? money(value) : number(value)} / ${currency ? money(target) : number(target)}</strong></div><meter min="0" max="${Math.max(1, target)}" value="${clamp(value, 0, Math.max(1, target))}" aria-label="${esc(label)}">${number(value)} of ${number(target)}</meter></div>`;
    return `<div class="stp-intro"><span class="stp-kicker">KEEP THE LIGHTS ON</span><p>Revenue only helps when a client accepts the work. Wages and rent continue every day, so protect the cash that carries your team to the next delivery.</p></div>
      <div class="stp-stats stp-stats-four">${stat('Cash available', money(state.cash))}${stat('Daily overhead', money(snap.dailyBurn), 'Wages, rent, equipment & debt')}${stat('Runway', Number.isFinite(snap.runway) ? `${Math.max(0, snap.runway)} days` : 'No fixed burn', 'At current daily overhead')}${stat('Outstanding debt', money(state.debt))}</div>
      <section class="stp-section"><h2>Build an independent studio</h2><p class="stp-caption">${state.wonCelebrated ? 'Launch goals met. Your studio can continue without the time limit.' : `Meet all three targets by the end of day 20. You are on day ${state.day}.`}</p><div class="stp-goals">${goalRow('Accepted client revenue', state.revenue, snap.goal.revenue, true)}${goalRow('Reputation', state.reputation, snap.goal.reputation)}${goalRow('Successful deliveries', state.delivered, snap.goal.delivered)}</div><p class="stp-caption">${esc(snap.nextUnlock)}</p></section>
      <section class="stp-section"><h2>Financing & space</h2><div class="stp-ledger-decisions"><article class="stp-sheet"><span class="stp-kicker">CASH RESERVE</span><h3>${state.debt > 0 ? 'Repay the business loan' : state.debtUsed ? 'Credit already used' : 'Business loan'}</h3><p>${state.debt > 0 ? `The studio owes ${money(state.debt)}. Up to $80 is deducted each evening. Repay the full remaining balance to end these installments.` : state.debtUsed ? 'The one-time credit line has been used. Future growth needs client revenue.' : 'Receive $1,200 now. The total debt is $1,560, repaid through $80 nightly installments. This loan is available only once per studio.'}</p>${state.debt > 0 ? btn(`Repay ${money(state.debt)}`, 'repay', '', '', state.cash < state.debt) : btn('Borrow $1,200 · owe $1,560', 'loan', '', '', state.debtUsed)}</article><article class="stp-sheet"><span class="stp-kicker">ROOM TO GROW</span><h3>${state.expansion === 2 ? 'Full studio unlocked' : `Expand the studio · level ${state.expansion + 1}`}</h3><p>${state.expansion === 2 ? 'All available floor space is yours. Rearrange it to support the work you want to win.' : esc(snap.nextUnlock)}</p>${btn(state.expansion === 2 ? 'Fully expanded' : `Expand · ${money(expandCost)}`, 'expand', '', '', !expansionAvailable)}</article></div></section>
      ${
        state.reviews.length
          ? `<section class="stp-section"><h2>Daily accounts</h2><div class="stp-table-wrap"><table class="stp-table"><caption>Latest working days. Cash is the closing balance.</caption><thead><tr><th scope="col">Day</th><th scope="col">Revenue</th><th scope="col">Wages</th><th scope="col">Rent & debt</th><th scope="col">Net</th><th scope="col">Cash</th></tr></thead><tbody>${state.reviews
              .slice(0, 7)
              .map(
                (review) =>
                  `<tr><th scope="row">${review.day}</th><td>${money(review.revenue)}</td><td>${money(review.wages)}</td><td>${money(review.rent)}</td><td class="${review.net < 0 ? 'stp-warn' : 'stp-good'}">${money(review.net)}</td><td>${money(review.cash)}</td></tr>`,
              )
              .join('')}</tbody></table></div></section>`
          : ''
      }
      <section class="stp-section"><h2>Studio record</h2>${
        state.logs.length
          ? `<ol class="stp-log">${state.logs
              .slice(0, 10)
              .map(
                (log) =>
                  `<li><span class="stp-log-day">DAY ${log.day}</span><div><strong>${esc(log.title)}</strong><p>${esc(log.text)}</p></div>${renderStatusIndicator({ className: `stp-log-dot ${log.kind}`, label: log.kind === 'bad' ? 'Setback' : log.kind === 'good' ? 'Progress' : 'Information' })}</li>`,
              )
              .join('')}</ol>`
          : empty('Your first page', 'The decisions you make will become the studio record.')
      }</section>`;
  }

  function build(snap: StudioSnapshot): string {
    return `<div class="stp-intro"><span class="stp-kicker">MAKE ROOM FOR WORK</span><p>Choose an object, then place it on the actual office floor. Furniture changes what your people can do and which clients you can take on.</p></div><div class="stp-budget-strip"><span>Available for building</span><strong>${money(snap.state.cash)}</strong></div>
      <div class="stp-build-grid">${snap.catalog.map((item) => `<article class="stp-sheet stp-catalog-item"><div class="stp-furniture-glyph is-${esc(item.kind)}" aria-hidden="true"><i></i><i></i><i></i></div><div class="stp-row stp-top"><div><span class="stp-kicker">${item.width} × ${item.height} FLOOR TILES</span><h2>${esc(item.name)}</h2></div><strong class="stp-price">${money(item.price)}</strong></div><p>${esc(item.description)}</p><p class="stp-caption">${snap.state.furniture.filter((f) => f.kind === item.kind).length} in your studio</p>${btn(`Place ${item.name.toLowerCase()}`, 'build', item.kind, 'is-primary', snap.state.cash < item.price)}</article>`).join('')}</div><p class="stp-caption">You pay when placement is confirmed. Keep the entrance and walking routes clear. Choose existing furniture on the floor to move or sell it.</p>`;
  }

  function furniture(snap: StudioSnapshot): string {
    const item = snap.state.furniture.find((f) => f.id === options.selectedFurnitureId);
    if (!item)
      return empty(
        'Choose something on the floor',
        'Select an existing object to inspect, move or sell it.',
      );
    const catalog = snap.catalog.find((c) => c.kind === item.kind);
    const worker = snap.state.workers.find((w) => w.deskId === item.id);
    const meetingInUse =
      item.kind === 'meeting' &&
      snap.state.furniture.filter((f) => f.kind === 'meeting').length === 1 &&
      sessions(snap).some(
        (session) => session.kind === 'mediation' || session.kind === 'project-review',
      );
    const saleBlocked =
      meetingInUse ||
      (item.kind === 'desk' &&
        snap.state.furniture.filter((f) => f.kind === 'desk').length <= snap.state.workers.length);
    const resale = Math.round((catalog?.price ?? 0) * 0.6);
    return `<div class="stp-intro"><span class="stp-kicker">ON YOUR FLOOR</span><h2>${esc(catalog?.name ?? item.kind)}</h2><p>${esc(catalog?.description ?? 'Studio equipment.')}</p></div><div class="stp-stats">${stat('Position', `Column ${item.col + 1} · row ${item.row + 1}`)}${stat('Footprint', `${item.rotation ? (catalog?.height ?? 1) : (catalog?.width ?? 1)} × ${item.rotation ? (catalog?.width ?? 1) : (catalog?.height ?? 1)} tiles`)}</div>${worker ? `<p class="stp-warning">${esc(worker.name)} uses this desk. ${saleBlocked ? 'Every worker needs a seat, so this workstation cannot be sold.' : 'Selling it moves them to an available spare workstation.'}</p>` : ''}<div class="stp-actions">${btn('Move on the floor', 'move', item.id, 'is-primary')}${btn(`Sell · receive ${money(resale)}`, 'sell', item.id, 'is-text-danger', saleBlocked, meetingInUse ? 'Finish the scheduled meeting before selling its only meeting table.' : '')}</div>${meetingInUse ? '<p class="stp-warning">A scheduled conversation or client review is using this meeting table. It can be sold after the session finishes.</p>' : ''}<p class="stp-caption">Moving enters placement mode. A move takes effect only when its new position is confirmed. Selling recovers 60% of the original price.</p>`;
  }

  function help(): string {
    return `<div class="stp-intro"><span class="stp-kicker">YOUR NAME ON THE DOOR</span><p>You are the founder. Build a working office, win briefs and keep a team employed long enough to create a studio that can stand on its own.</p></div><section class="stp-section"><h2>Follow the people behind the work</h2><p>Click a conversation marker, a story invitation or Journal to follow studio stories. J opens the same Journal. Real contributions can lead to authorship, outside offers and a reason to stay. Deliveries can lead to client follow-through; experienced colleagues can pass on their knowledge. Each thread remembers what caused it, what you said and what happened later.</p><p>Choices show their costs and deadlines before you commit. Some reserve people’s working time; others change future wages or relationships. Story conversations pause the clock while you read, but waiting until tomorrow can still have consequences. The speaker button enables optional room, rain and work sounds.</p></section>
      <ol class="stp-guide"><li><span>01</span><div><h2>Make a place to work</h2><p>Open Build and choose furniture. Place it directly on the office floor. Every worker needs a desk; specialist equipment unlocks more ambitious client work.</p></div></li><li><span>02</span><div><h2>Choose a promise you can keep</h2><p>Open Clients, inspect a brief and change its scope and pitch approach. Watch the fee, workload, quality promise and rival score change before you bid.</p></div></li><li><span>03</span><div><h2>Put the right people on it</h2><p>Use People to assign a person to a contract. Match their strongest skill to the brief. People work while time passes; tired people need breaks.</p></div></li><li><span>04</span><div><h2>Get your own hands involved</h2><p>Open Projects and choose Work on it yourself for a hands-on session. It uses 60 office minutes and adds 10 founder fatigue, once per project each day. Review the completed work, revise if necessary, and deliver it to the client.</p></div></li><li><span>05</span><div><h2>Leave enough for tomorrow</h2><p>Wages and rent are charged each day. Check Finances for runway, borrowing, expansion and the studio goals. A big contract is only useful if you survive until it pays.</p></div></li></ol>
      <section class="stp-section"><h2>A studio with a memory</h2><p>In People, train a person to develop a skill. Relationships shows who works well together and lets you schedule a conversation at a meeting table. These activities cost time and money: only the participants pause production, and their assignments resume when the session ends.</p><p>In Clients, your Client book records accepted work and missed promises. A founder check-in can rebuild trust after a successful delivery. At 56 trust, established clients become eligible for repeat invitations, at most once every three days. Returning work still needs a winning bid and a delivery. Rival studios shows competitors’ specialties and momentum; the live bid comparison explains their effects.</p><p class="stp-caption">An accepted booking returns you to the floor. Use the clock controls if paused, and watch the session finish before expecting its benefit. Training skills, relationships and client records persist when you save.</p></section><section class="stp-section"><h2>Flagship work has checkpoints</h2><p>Three-stage commissions move through analysis, specialist production and client handoff. Each milestone keeps its own work and quality. Staff stay assigned while a checkpoint waits, but no production happens until you approve it and resolve any scope request. A client review reserves the founder for 30 minutes at a meeting table. The first two signed milestones earn 20% and 30% of the contract; final delivery earns the unpaid balance.</p><p>Revise a weak milestone up to three times, carrying 45% of its old quality weight into new work. You can also reduce its required quality by 8 once, down to 45, at a cost of 4 client trust and 8% of the unpaid fee. A client’s extra request can become paid work with more time, be absorbed as a favor, or be declined to protect the original agreement.</p></section><section class="stp-section"><h2>Careers make management personal</h2><p>The Ambitions tab in People records actual work in each person’s specialty. Their first 120 units unlock a one-time morale and skill reward. Staff can ask for specialty training, rest or ownership. Make a promise and deliver before closing on the displayed day, offer a permanent 15% raise, or decline honestly. A broken promise costs more morale than an honest no. Training uses cash and an hour; rest and ownership take real time on the working clock.</p></section>      <section class="stp-section"><h2>When the studio gets difficult</h2><p>Negotiate before a deadline becomes a failure. A smaller promise can be safer than a larger fee. Keep enough cash for your team, and remember that a rushed week can leave people exhausted the next morning.</p><p class="stp-caption">Menus pause the working clock. Close this panel to return to the office; the controls shown on the floor handle movement, camera and placement.</p></section><section class="stp-section"><h2>Keyboard shortcuts</h2>${renderKeyboardGuide('studio')}</section><div class="stp-actions">${btn('Back to my studio', 'close', '', 'is-primary')}</div>`;
  }

  function draw(preserveFocus = false): void {
    if (disposed) return;
    const active =
      document.activeElement instanceof HTMLElement && container.contains(document.activeElement)
        ? document.activeElement.dataset.studioFocus
        : undefined;
    const scrollTop = container.scrollTop;
    const snap = engine.getSnapshot();
    const contents =
      panel === 'projects'
        ? projects(snap)
        : panel === 'team'
          ? team(snap)
          : panel === 'market'
            ? market(snap)
            : panel === 'ledger'
              ? ledger(snap)
              : panel === 'build'
                ? build(snap)
                : panel === 'furniture'
                  ? furniture(snap)
                  : help();
    const tabs = viewTabs[panel];
    const tabbar = tabs
      ? `<div class="stp-tabs" role="tablist" aria-label="${panel === 'team' ? 'People views' : 'Client views'}">${Object.entries(
          tabs,
        )
          .map(
            ([id, label]) =>
              `<button type="button" role="tab" id="stp-tab-${serial}-${id}" aria-controls="stp-view-${serial}" aria-selected="${id === selectedTab}" tabindex="${id === selectedTab ? '0' : '-1'}" data-studio-action="view-tab" data-id="${id}" ${focusAttr(`view-tab:${id}`)}>${esc(label)}</button>`,
          )
          .join('')}</div>`
      : '';
    container.innerHTML = `<div class="studio-panels" data-studio-panel="${panel}">${tabbar}${tabs ? `<div id="stp-view-${serial}" role="tabpanel" aria-labelledby="stp-tab-${serial}-${selectedTab}" tabindex="0">${contents}</div>` : contents}</div>`;
    container.scrollTop = scrollTop;
    if (preserveFocus && active)
      Array.from(container.querySelectorAll<HTMLElement>('[data-studio-focus]'))
        .find((node) => node.dataset.studioFocus === active)
        ?.focus({ preventScroll: true });
  }

  container.addEventListener(
    'click',
    (event) => {
      const element =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('button[data-studio-action]')
          : null;
      if (!element || !container.contains(element) || element.disabled || disposed) return;
      const action = element.dataset.studioAction;
      const id = element.dataset.id ?? '';
      if (action === 'view-tab' && viewTabs[panel]?.[id]) {
        selectedTab = id;
        rememberedTabs.set(panel, id);
        container.scrollTop = 0;
        draw(true);
        return;
      }
      if (action === 'stage-review' || action === 'stage-revise' || action === 'stage-concede') {
        options.onAction({ type: action, projectId: id });
        return;
      }
      if (action === 'scope-paid' || action === 'scope-protect' || action === 'scope-absorb') {
        options.onAction({
          type: 'scope-change',
          projectId: id,
          choice:
            action === 'scope-paid' ? 'paid' : action === 'scope-protect' ? 'protect' : 'absorb',
        });
        return;
      }
      if (
        action === 'request-promise' ||
        action === 'request-raise' ||
        action === 'request-decline'
      ) {
        options.onAction({
          type: 'staff-request',
          workerId: id,
          choice:
            action === 'request-promise'
              ? 'promise'
              : action === 'request-raise'
                ? 'raise'
                : 'decline',
        });
        return;
      }
      if (action === 'train') {
        const worker = engine.getSnapshot().state.workers.find((worker) => worker.id === id);
        if (worker) options.onAction({ type: 'train', workerId: id, skill: selectedSkill(worker) });
        return;
      }
      if (action === 'bond-session') {
        const [workerA, workerB] = id.split('|');
        if (workerA && workerB) options.onAction({ type: 'bond-session', workerA, workerB });
        return;
      }
      if (action === 'client-care') {
        options.onAction({ type: 'client-care', client: id });
        return;
      }
      if (action === 'select-brief') {
        selectedBrief = id;
        draw(true);
        return;
      }
      if (action === 'close') {
        options.onClose();
        return;
      }
      if (action === 'build') {
        options.onBuild(id as StudioFurnitureKind);
        return;
      }
      if (action === 'move') {
        options.onMove(id);
        return;
      }
      if (action === 'manual') {
        options.onManual(id);
        return;
      }
      if (action === 'bid') {
        const settings = settingsFor(id);
        options.onAction({ type: 'bid', briefId: id, ...settings });
        return;
      }
      if (action === 'assign') {
        const snap = engine.getSnapshot();
        const worker = snap.state.workers.find((w) => w.id === id);
        const defaultAssignment = snap.state.projects.some(
          (p) => p.id === worker?.projectId && p.status === 'active',
        )
          ? worker?.projectId
          : null;
        options.onAction({
          type: 'assign',
          workerId: id,
          projectId: (assignments.get(id) ?? defaultAssignment ?? '') || null,
        });
        return;
      }
      if (action === 'policy' && (id === 'balanced' || id === 'craft' || id === 'crunch')) {
        options.onAction({ type: 'policy', policy: id });
        return;
      }
      if (action === 'deliver' || action === 'rework' || action === 'negotiate') {
        options.onAction({ type: action, projectId: id });
        return;
      }
      if (action === 'hire' || action === 'dismiss' || action === 'sell') {
        options.onAction({ type: action, id });
        return;
      }
      if (action === 'break') {
        options.onAction({ type: 'break', workerId: id });
        return;
      }
      if (action === 'loan' || action === 'repay' || action === 'expand') {
        options.onAction({ type: action });
        return;
      }
    },
    { signal: abort.signal },
  );
  container.addEventListener(
    'change',
    (event) => {
      const element = event.target;
      if (!(element instanceof HTMLSelectElement) || !container.contains(element) || disposed)
        return;
      const id = element.dataset.id ?? '';
      if (element.dataset.studioChange === 'assignment') {
        assignments.set(id, element.value);
        return;
      }
      if (element.dataset.studioChange === 'training' && Object.hasOwn(skillLabel, element.value)) {
        trainingSkills.set(id, element.value as StudioSkill);
        draw(true);
        return;
      }
      const settings = settingsFor(id);
      if (
        element.dataset.studioChange === 'scope' &&
        (element.value === 'lean' || element.value === 'full' || element.value === 'premium')
      )
        settings.scope = element.value;
      else if (
        element.dataset.studioChange === 'approach' &&
        (element.value === 'value' || element.value === 'balanced' || element.value === 'quality')
      )
        settings.approach = element.value;
      else return;
      draw(true);
    },
    { signal: abort.signal },
  );
  container.addEventListener(
    'keydown',
    (event) => {
      const element =
        event.target instanceof HTMLElement
          ? event.target.closest<HTMLButtonElement>('[role="tab"]')
          : null;
      if (!element || !container.contains(element) || !viewTabs[panel] || disposed) return;
      const ids = Object.keys(viewTabs[panel]),
        index = ids.indexOf(element.dataset.id ?? '');
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % ids.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + ids.length) % ids.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = ids.length - 1;
      else return;
      event.preventDefault();
      event.stopPropagation();
      selectedTab = ids[next];
      rememberedTabs.set(panel, selectedTab);
      container.scrollTop = 0;
      draw();
      container
        .querySelector<HTMLButtonElement>(`#stp-tab-${serial}-${selectedTab}`)
        ?.focus({ preventScroll: true });
    },
    { signal: abort.signal },
  );
  draw();
  return () => {
    disposed = true;
    abort.abort();
  };
}
