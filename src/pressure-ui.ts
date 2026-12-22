import { createLiveRegion } from './a11y-ui';
import type {
  PressureAction,
  PressureApproach,
  PressureBridge,
  PressureChoice,
  PressureProjectView,
  PressureSnapshot,
  PressureStageView,
  ProjectScope,
  WorkApproach,
} from './pressure-contract';
import './pressure-ui.css';

export type PressureTab = 'work' | 'pace' | 'record';
export interface PressureOptions {
  onResult: (result: ReturnType<PressureBridge['act']>) => void;
  onWork: (projectId: string, stageId: string, approach: WorkApproach) => void;
  onClose?: () => void;
  initialTab?: PressureTab;
}

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const num = (value: number): number => (Number.isFinite(value) ? Math.round(value * 10) / 10 : 0);
const pct = (value: number): number => Math.max(0, Math.min(100, num(value)));
const quality = (value: number): string => `${num(value * 100)}%`;
const cash = (value: number): string =>
  `${value < 0 ? '−' : ''}$${Math.abs(Math.round(value)).toLocaleString('en-US')}`;
const minutes = (value: number): string => `${Math.max(0, Math.ceil(value))} min`;
const signed = (value: number): string =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(num(value))}`;
const paragraphs = (value: string): string =>
  value
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
const stationName = (value: string): string =>
  (
    ({
      desk: 'Your desk',
      archive: 'Records archive',
      meeting: 'Meeting room',
      printer: 'Print station',
      inbox: 'Your desk',
    }) as Record<string, string>
  )[value] || value;
const scopeName = (value: ProjectScope): string =>
  ({ lean: 'Lean', full: 'Full', bold: 'Bold' })[value];
const statusName = (value: PressureStageView['status']): string =>
  ({
    locked: 'Waiting',
    ready: 'Ready',
    rework: 'Needs rework',
    complete: 'Complete',
    delegated: 'In progress',
    waived: 'Out of scope',
  })[value];
const glyph = (name: 'arrow' | 'clock' | 'check' | 'work' | 'note' | 'person' | 'leaf'): string => {
  const paths = {
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    work: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12h18M10 12v3h4v-3"/>',
    note: '<path d="M6 3h13v18H6zM6 7H3M6 12H3M6 17H3M10 8h5M10 12h5M10 16h3"/>',
    person: '<circle cx="12" cy="8" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
    leaf: '<path d="M20 3C9 3 4 6 4 12a7 7 0 0 0 7 7c6 0 9-5 9-16Z M4 21 15 10"/>',
  };
  return `<svg class="pr-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
};
let instanceId = 0;

/** Owns the project desk body. The caller owns the modal, game clock and work minigame. */
export function mountPressure(
  container: HTMLElement,
  bridge: PressureBridge,
  options: PressureOptions,
): () => void {
  const uid = `pr-${++instanceId}`;
  const root = document.createElement('section');
  root.className = 'pr';
  root.setAttribute('aria-label', 'Projects and working pace');
  container.replaceChildren(root);
  container.classList.add('pr-host');
  const liveRegion = createLiveRegion(container);
  const modal = container.closest('.modal');
  modal?.classList.add('pr-modal');
  let disposed = false;
  let active: PressureTab = options.initialTab || 'work';
  let notice = '',
    noticeBad = false;
  let snapshot: PressureSnapshot;
  let actions = new Map<string, () => void>();
  let actionIndex = 0;
  const selectedStages = new Map<string, string>();
  const detailsOpen = new Map<string, boolean>();
  const focusData = (key: string): string => `data-pr-focus="${esc(key)}"`;
  const bind = (fn: () => void): string => {
    const id = `a${++actionIndex}`;
    actions.set(id, fn);
    return id;
  };

  function perform(action: PressureAction, focusKey: string): void {
    const result = bridge.act(action);
    notice = result.message || result.title;
    noticeBad = !result.ok;
    liveRegion.announce(notice);
    options.onResult(result);
    if (!disposed && container.isConnected) render(focusKey);
  }
  function control(
    choice: PressureChoice,
    key: string,
    fn: () => void,
    primary = false,
    showDetail = true,
  ): string {
    const action = bind(fn),
      reasonId = `${uid}-${action}-reason`;
    return `<div class="pr-control"><button type="button" class="pr-button ${primary ? 'is-primary' : ''}" data-pr-action="${action}" ${focusData(key)}${choice.disabled ? ' disabled' : ''}${choice.disabled && choice.reason ? ` aria-describedby="${reasonId}"` : ''}><span>${esc(choice.label)}</span>${glyph(choice.disabled ? 'clock' : 'arrow')}</button>${showDetail && choice.detail ? `<p class="pr-detail">${esc(choice.detail)}</p>` : ''}${choice.disabled && choice.reason ? `<p class="pr-reason" id="${reasonId}">${esc(choice.reason)}</p>` : ''}</div>`;
  }
  function actionControl(
    choice: PressureChoice,
    key: string,
    action: PressureAction,
    primary = false,
    showDetail = true,
  ): string {
    return control(choice, key, () => perform(action, key), primary, showDetail);
  }
  function detail(key: string, label: string, content: string, classes = ''): string {
    return `<details class="pr-details ${classes}" data-pr-details="${esc(key)}"${detailsOpen.get(key) ? ' open' : ''}><summary ${focusData(`details-${key}`)}>${esc(label)}</summary><div>${content}</div></details>`;
  }
  function approachMarkup(
    project: PressureProjectView,
    stage: PressureStageView,
    approach: PressureApproach,
  ): string {
    const key = `work-${project.id}-${stage.id}-${approach.id}`;
    return `<article class="pr-approach"><span>${approach.id === 'rush' ? 'Save time' : approach.id === 'careful' ? 'Protect quality' : 'Steady pace'}</span><h4>${esc(approach.label)}</h4><p>${esc(approach.detail)}</p><div class="pr-costs"><span><strong>${minutes(approach.minutes)}</strong></span><span>Net quality <strong>${signed(approach.qualityModifier * 100)} pts</strong></span><span>Fatigue <strong>${signed(approach.fatigue)}</strong></span></div>${control({ id: approach.id, label: `${stage.status === 'rework' ? 'Rework' : 'Work'} · ${approach.label}`, detail: '', disabled: approach.disabled, reason: approach.reason }, key, () => options.onWork(project.id, stage.id, approach.id), approach.id === 'focused', false)}</article>`;
  }
  function stageMarkup(project: PressureProjectView, stage: PressureStageView): string {
    const done = stage.status === 'complete' || stage.status === 'waived';
    const job = snapshot.jobs.find(
      (job) => job.projectId === project.id && job.stageId === stage.id && job.status === 'working',
    );
    const nextWork = stage.status === 'ready' || stage.status === 'rework';
    const delegates = stage.delegation
      .map((person) => {
        const key = `delegate-${project.id}-${stage.id}-${person.npcId}`;
        return `<article class="pr-person-option"><h4>${esc(person.name)}</h4><p>${minutes(person.minutes)} · ${cash(person.cost)} · Expected quality ${quality(person.quality)}</p>${actionControl({ id: person.npcId, label: `Ask ${person.name.split(' ')[0]}`, detail: '', disabled: !person.available, reason: person.reason }, key, { type: 'delegate', projectId: project.id, stageId: stage.id, npcId: person.npcId }, false, false)}</article>`;
      })
      .join('');
    return `<section class="pr-stage" aria-labelledby="${uid}-stage-title-${esc(project.id)}"><header class="pr-stage-head"><div><span class="pr-kicker">${done ? 'Work recorded' : nextWork ? 'Your next decision' : 'Stage status'} · ${esc(stationName(stage.station))}</span><h4 id="${uid}-stage-title-${esc(project.id)}">${esc(stage.title)}</h4><p>${esc(stage.detail)}</p></div><span class="pr-pill ${stage.status === 'rework' ? 'is-warning' : stage.status === 'locked' ? 'is-quiet' : ''}">${esc(statusName(stage.status))}</span></header><div class="pr-stage-body">${stage.reason ? `<div class="pr-stage-note ${stage.status === 'rework' ? 'is-warning' : ''}">${esc(stage.reason)}</div>` : ''}${stage.attempts > 0 && stage.status !== 'waived' ? `<p class="pr-subheading">Quality ${quality(stage.quality)} / ${quality(stage.requiredQuality)} required · ${num(stage.attempts)} ${stage.attempts === 1 ? 'attempt' : 'attempts'}</p>` : stage.status !== 'waived' ? `<p class="pr-subheading">Required quality: ${quality(stage.requiredQuality)}</p>` : ''}${job ? `<div class="pr-stage-note">${esc(job.npcName)} is working on this stage. Due ${esc(job.due)}. Expected quality ${quality(job.quality)}.</div>` : ''}${nextWork ? `<span class="pr-kicker">Choose how you work</span><div class="pr-approaches">${stage.approaches.map((a) => approachMarkup(project, stage, a)).join('')}</div>${delegates ? detail(`delegation-${project.id}-${stage.id}`, 'Ask someone to take this stage', `<div class="pr-delegates">${delegates}</div>`) : ''}` : ''}${done ? `<p class="pr-inline-message">${stage.status === 'waived' ? 'This stage is outside the agreed scope.' : 'This stage is finished. Select the next stage above to see what needs to happen.'}</p>` : ''}</div></section>`;
  }
  function projectChoice(
    project: PressureProjectView,
    id: 'review' | 'extend' | 'escalate' | 'deliver',
    primary = false,
  ): string {
    const choice = project.choices.find((c) => c.id === id);
    if (!choice) return '';
    return actionControl(
      choice,
      `${id}-${project.id}`,
      { type: id, projectId: project.id },
      primary,
    );
  }
  function setbackMarkup(project: PressureProjectView): string {
    const setback = project.setback;
    if (setback.status === 'resolved')
      return detail(
        `setback-${project.id}`,
        'The setback, resolved',
        `<p class="pr-inline-message">${esc(setback.detail)}</p>`,
      );
    if (setback.status === 'forecast')
      return `<div class="pr-stage-note" style="margin-top:19px"><span class="pr-kicker">Watch for this</span><strong>${esc(setback.title)}</strong><p>${esc(setback.forecast)}</p></div>`;
    const choices = setback.choices
      .map((choice) => {
        const id = choice.id as 'verify' | 'specialist' | 'cut';
        if (!['verify', 'specialist', 'cut'].includes(id)) return '';
        return actionControl(choice, `resolve-${project.id}-${choice.id}`, {
          type: 'resolve',
          projectId: project.id,
          choice: id,
        });
      })
      .join('');
    return `<aside class="pr-recovery" style="margin-top:21px"><span class="pr-kicker">The plan has changed</span><h4>${esc(setback.title)}</h4><p>${esc(setback.detail)}</p><div class="pr-actions">${choices}</div></aside>`;
  }
  function projectMarkup(project: PressureProjectView, secondary = false): string {
    const requiredStages = project.stages.filter((s) => s.status !== 'waived');
    const completed = requiredStages.filter((s) => s.status === 'complete').length;
    const chosen = selectedStages.get(project.id);
    const stage =
      project.stages.find((s) => s.id === chosen) ||
      project.stages.find((s) => s.status === 'rework') ||
      project.stages.find((s) => s.status === 'ready') ||
      project.stages.find((s) => s.status === 'delegated') ||
      project.stages.find((s) => s.status === 'locked') ||
      project.stages.at(-1);
    if (stage) selectedStages.set(project.id, stage.id);
    const scopeOptions = project.scopeChoices
      .map((choice) => {
        const scope = choice.id as ProjectScope;
        if (!['lean', 'full', 'bold'].includes(scope)) return '';
        return actionControl(choice, `scope-${project.id}-${scope}`, {
          type: 'scope',
          projectId: project.id,
          scope,
        });
      })
      .join('');
    const intro = project.brief.split(/(?<=[.!?])\s+/)[0] || project.brief;
    const projectActive = project.status === 'active';
    if (
      projectActive &&
      project.debt > 0 &&
      completed === requiredStages.length &&
      !detailsOpen.has(`adjustments-${project.id}`)
    )
      detailsOpen.set(`adjustments-${project.id}`, true);
    return `<article class="pr-project"><div class="pr-topline"><span class="pr-kicker">${project.stretch ? 'Stretch commission' : secondary ? 'Another commission' : 'Current commission'} · ${esc(project.client)}</span><span class="pr-pill ${project.status === 'missed' ? 'is-danger' : projectActive ? '' : 'is-quiet'}">${projectActive ? scopeName(project.scope) + ' scope' : project.status === 'delivered' ? 'Delivered' : 'Missed deadline'}</span></div><header class="pr-heading"><div><h3>${esc(project.title)}</h3><p>${esc(intro)}</p></div><aside class="pr-deadline"><span>${glyph('clock')}${projectActive ? 'Client deadline' : 'Deadline'}</span><strong>${esc(project.deadline)}</strong><small>${projectActive ? esc(project.capacityLabel) : esc(project.status === 'delivered' ? 'Delivery recorded' : 'Outcome recorded')}</small></aside></header><div class="pr-meta"><div>Fee <strong>${cash(project.reward)}</strong></div><div>Quality target <strong>${quality(project.qualityTarget)}</strong></div><div>Standing <strong>${signed(project.standingReward)}</strong></div>${project.debt > 0 ? `<div>Correction points <strong>${num(project.debt)}</strong></div>` : ''}</div>${project.brief !== intro ? `<details class="pr-brief" data-pr-details="brief-${esc(project.id)}"${detailsOpen.get(`brief-${project.id}`) ? ' open' : ''}><summary ${focusData(`details-brief-${project.id}`)}>Read the client brief</summary><div>${paragraphs(project.brief)}</div></details>` : ''}${
      projectActive
        ? `<div class="pr-section-heading"><div><span class="pr-kicker">Each stage unlocks the next</span><h3>The work</h3></div><p>${completed} of ${requiredStages.length} required stages complete</p></div><ol class="pr-stage-flow" style="grid-template-columns:repeat(${Math.max(1, Math.min(4, project.stages.length))},minmax(0,1fr))" aria-label="Project stages">${project.stages
            .map((s, index) => {
              const key = `stage-${project.id}-${s.id}`;
              const action = bind(() => {
                selectedStages.set(project.id, s.id);
                render(key);
              });
              return `<li><button type="button" class="${stage?.id === s.id ? 'is-selected' : ''} ${s.status === 'complete' || s.status === 'waived' ? 'is-complete' : ''}" data-pr-action="${action}" ${focusData(key)} aria-pressed="${stage?.id === s.id}"><span aria-hidden="true">${s.status === 'complete' ? glyph('check') : String(index + 1).padStart(2, '0')}</span><span><strong>${esc(s.title)}</strong><small>${esc(statusName(s.status))}</small></span></button></li>`;
            })
            .join(
              '',
            )}</ol>${project.deliverable ? `<div class="pr-resolved">${glyph('check')}<div><h4>Ready for the client.</h4><p>${esc(project.deliveryReason || 'The agreed work is complete. Send the delivery to close this commission.')}</p></div></div>` : ''}${project.setback.status === 'active' ? setbackMarkup(project) : ''}${stage && !project.deliverable ? stageMarkup(project, stage) : ''}${project.setback.status !== 'active' ? setbackMarkup(project) : ''}<section class="pr-project-actions"><span class="pr-kicker">${project.deliverable ? 'Close the loop' : 'Before you send it'}</span>${projectChoice(project, 'deliver', true)}${detail(`adjustments-${project.id}`, 'Review quality, scope and deadline', `${projectChoice(project, 'review')}<div class="pr-actions">${projectChoice(project, 'extend')}${projectChoice(project, 'escalate')}</div>${scopeOptions ? `<div class="pr-section-heading"><div><span class="pr-kicker">Choose what you promise</span><h3>Agree the scope</h3></div><p>Current: ${scopeName(project.scope)}</p></div><div class="pr-actions">${scopeOptions}</div>` : ''}`)}</section>`
        : `<div class="pr-resolved">${glyph(project.status === 'delivered' ? 'check' : 'clock')}<div><h4>${project.status === 'delivered' ? 'Commission complete.' : 'This one is on the record.'}</h4><p>${esc(project.outcome)}</p></div></div>`
    }</article>`;
  }
  function empty(title: string, body: string): string {
    return `<div class="pr-empty">${glyph('work')}<h3>${esc(title)}</h3><p>${esc(body)}</p>${options.onClose ? control({ id: 'close', label: 'Back to the office', detail: '' }, 'close', () => options.onClose?.()) : ''}</div>`;
  }
  function work(): string {
    if (!snapshot.active)
      return empty(
        'The next brief is on its way.',
        `Client commissions begin on day ${num(snapshot.startsDay)}. Your current shift stays as it is. Open People & pace to choose the pressure you want for the coming days.`,
      );
    const primary =
      snapshot.projects.find((p) => !p.stretch && p.status === 'active') ||
      snapshot.projects.find((p) => p.status === 'active') ||
      snapshot.projects.find((p) => !p.stretch) ||
      snapshot.projects[0];
    const others = snapshot.projects.filter((p) => p.id !== primary?.id);
    return `${snapshot.warnings.length ? `<div class="pr-stage-note ${snapshot.probation ? 'is-danger' : snapshot.workload.overloaded ? 'is-warning' : ''}">${snapshot.warnings.map(esc).join('<br>')}</div>` : ''}${primary ? projectMarkup(primary) : empty('Space for the next commission.', 'Your next client brief will appear here when a new project opens. Check the record for completed work.')}${others.map((p) => `<details class="pr-other-project" data-pr-details="project-${esc(p.id)}"${detailsOpen.get(`project-${p.id}`) ? ' open' : ''}><summary ${focusData(`details-project-${p.id}`)}><span><span class="pr-kicker">${p.stretch ? 'Optional stretch' : 'Another commission'} · ${esc(p.client)}</span><strong>${esc(p.title)}</strong><small>${esc(p.deadline)} · ${cash(p.reward)} · ${esc(p.status === 'active' ? p.capacityLabel : p.status)}</small></span>${glyph('arrow')}</summary>${projectMarkup(p, true)}</details>`).join('')}${!snapshot.projects.some((p) => p.stretch) && snapshot.stretchOffer.title ? detail('stretch-offer', 'An optional stretch commission', `<span class="pr-kicker">You decide how much to take on</span><h4>${esc(snapshot.stretchOffer.title)}</h4><p class="pr-inline-message">${esc(snapshot.stretchOffer.detail)}</p><div class="pr-actions is-single">${actionControl({ id: 'acceptStretch', label: 'Take the stretch commission', detail: '', disabled: !snapshot.stretchOffer.available, reason: snapshot.stretchOffer.reason }, 'accept-stretch', { type: 'acceptStretch' })}</div>`) : ''}`;
  }
  function metric(
    label: string,
    value: string,
    body: string,
    bar: number | null = null,
    tone = '',
  ): string {
    return `<article class="pr-metric ${tone}"><span>${esc(label)}</span><strong>${esc(value)}</strong><p>${esc(body)}</p>${bar !== null ? `<div class="pr-track" aria-hidden="true"><span style="width:${pct(bar)}%"></span></div>` : ''}</article>`;
  }
  function pace(): string {
    const s = snapshot;
    const activeJobs = s.jobs.filter((job) => job.status === 'working');
    const modes = s.difficulties
      .map((mode) => {
        const key = `mode-${mode.id}`,
          selected = (s.pendingDifficulty || s.difficulty) === mode.id;
        const action = bind(() => perform({ type: 'difficulty', difficulty: mode.id }, key));
        return `<div class="pr-mode ${s.difficulty === mode.id ? 'is-active' : ''}"><button type="button" class="${selected ? 'is-selected' : ''}" aria-pressed="${selected}" data-pr-action="${action}" ${focusData(key)}><span class="pr-mode-state">${s.pendingDifficulty === mode.id ? 'Next shift' : s.difficulty === mode.id ? 'Current pace' : 'Choose this pace'}</span><strong>${esc(mode.label)}</strong><small>${esc(mode.detail)}</small></button></div>`;
      })
      .join('');
    return `<header class="pr-intro"><span class="pr-kicker">Day ${num(s.day)} · ${esc(s.time)}</span><h3>There is only so much day.</h3><p>Deadlines, your energy and other people’s time all belong in the plan.</p></header><div class="pr-metrics">${metric('Fatigue', `${num(s.fatigue)} / 100`, 'Carries from one shift to the next.', s.fatigue, s.qualityPenalty > 0 ? 'is-warning' : '')}${metric('Quality penalty', `${num(s.qualityPenalty * 100)} pts`, s.qualityPenalty > 0 ? 'Current reduction from fatigue.' : 'No fatigue penalty at this moment.')}${metric('Professional standing', `${num(s.standing)} / 100`, s.standingLabel, s.standing, s.probation ? 'is-danger' : '')}</div>${s.probation ? `<aside class="pr-recovery"><span class="pr-kicker">A chance to rebuild</span><h4>Your work is under review.</h4><p>${esc(s.standingLabel)}</p>${s.warnings.length ? `<p style="margin-top:9px">${s.warnings.map(esc).join('<br>')}</p>` : ''}</aside>` : ''}<section class="pr-forecast"><span class="pr-kicker">Your commitments</span><h4>${s.workload.overloaded ? 'The plan needs more room.' : 'Know what fits.'}</h4><p>${esc(s.workload.detail)}</p><div class="pr-forecast-list"><div><span>Available work time</span><strong>${minutes(s.workload.availableMinutes)}</strong></div><div><span>Total forecast for this shift</span><strong>${minutes(s.workload.committedMinutes)}</strong></div><div><span>Of which daily tasks</span><strong>${minutes(s.workload.dailyTaskMinutes)}</strong></div></div></section><section class="pr-forecast"><span class="pr-kicker">After the shift</span><h4>Recover tonight.</h4><p>${esc(s.recovery)}</p></section><section><div class="pr-section-heading"><div><span class="pr-kicker">Shared work</span><h3>Who has what</h3></div><p>${activeJobs.length} active ${activeJobs.length === 1 ? 'assignment' : 'assignments'}</p></div>${
      s.jobs.length
        ? `<div class="pr-people">${s.jobs
            .map((job) => {
              const p = s.projects.find((p) => p.id === job.projectId),
                stage = p?.stages.find((stage) => stage.id === job.stageId);
              return `<article class="pr-person"><div><h4>${esc(job.npcName)}</h4><p>${esc(stage?.title || 'Project stage')}${p ? ` · ${esc(p.title)}` : ''}</p><p>${job.status === 'working' ? `Due ${esc(job.due)}` : job.status === 'complete' ? 'Work returned' : 'Assignment interrupted'}</p></div><div class="pr-person-load"><strong>${quality(job.quality)}</strong><small>${job.status === 'working' ? 'Expected quality' : 'Quality'}</small><span class="pr-pill ${job.status === 'interrupted' ? 'is-warning' : ''}" style="margin-top:7px">${esc(job.status === 'working' ? 'Working' : job.status === 'complete' ? 'Complete' : 'Interrupted')}</span></div></article>`;
            })
            .join('')}</div>`
        : `<p class="pr-inline-message">Nobody is assigned to a project stage yet. Open a ready stage in Work to compare who is available, what they charge and the quality they expect to deliver.</p>`
    }</section><section><div class="pr-section-heading"><div><span class="pr-kicker">Choose your challenge</span><h3>The pace of the office</h3></div></div><div class="pr-modes" role="group" aria-label="Game difficulty">${modes}</div><p class="pr-mode-footnote">${s.pendingDifficulty ? `${esc(s.difficulties.find((m) => m.id === s.pendingDifficulty)?.label || s.pendingDifficulty)} is queued for the next shift.` : 'Changes take effect next shift.'} Current commissions retain their agreed terms.</p></section>`;
  }
  function record(): string {
    const history = [...snapshot.history].sort((a, b) => b.day - a.day);
    const journal = [...snapshot.journal].sort((a, b) => b.day - a.day);
    return `<header class="pr-intro"><span class="pr-kicker">Client work · Personal record</span><h3>What the work leaves behind.</h3><p>Delivered promises, missed deadlines and the decisions that changed the plan.</p></header>${history.length ? `<section><div class="pr-section-heading"><div><span class="pr-kicker">Finished commissions</span><h3>The delivery record</h3></div></div><div class="pr-journal">${history.map((item) => `<article class="pr-record"><div class="pr-record-date"><span>Day</span><strong>${num(item.day)}</strong></div><div><h4>${esc(item.title)} <span class="pr-pill ${item.status === 'missed' ? 'is-warning' : ''}">${item.status === 'delivered' ? 'Delivered' : 'Missed'}</span></h4><p>${esc(item.outcome)}</p><small>Quality ${quality(item.quality)} · ${cash(item.reward)}</small></div></article>`).join('')}</div></section>` : ''}${journal.length ? `<section><div class="pr-section-heading"><div><span class="pr-kicker">As it happened</span><h3>Notes from the work</h3></div></div><div class="pr-journal">${journal.map((item) => `<article class="pr-record"><div class="pr-record-date"><span>Day</span><strong>${num(item.day)}</strong></div><div><h4>${esc(item.title)}</h4><p>${esc(item.body)}</p></div></article>`).join('')}</div></section>` : ''}${!history.length && !journal.length ? empty('A fresh professional record.', 'Your commissions and decisions will be recorded here as the work unfolds.') : ''}`;
  }
  function render(focusKey?: string): void {
    if (disposed) return;
    const scroll = container.scrollTop;
    for (const el of root.querySelectorAll<HTMLDetailsElement>('details[data-pr-details]'))
      detailsOpen.set(el.dataset.prDetails || '', el.open);
    const previousFocus =
      focusKey ||
      (root.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)?.dataset.prFocus
        : undefined);
    snapshot = bridge.getSnapshot();
    actions = new Map();
    actionIndex = 0;
    const tabs: [PressureTab, string][] = [
      ['work', 'Work'],
      ['pace', 'People & pace'],
      ['record', 'The record'],
    ];
    root.innerHTML = `<nav class="pr-tabs" role="tablist" aria-label="Project desk">${tabs.map(([id, label]) => `<button type="button" role="tab" id="${uid}-tab-${id}" aria-controls="${uid}-panel" aria-selected="${active === id}" tabindex="${active === id ? 0 : -1}" class="${active === id ? 'is-active' : ''}" data-pr-tab="${id}" ${focusData(`tab-${id}`)}>${esc(label)}${id === 'work' && snapshot.projects.some((p) => p.status === 'active') ? `<span class="pr-tab-count">${snapshot.projects.filter((p) => p.status === 'active').length}</span>` : ''}</button>`).join('')}</nav>${notice ? `<div class="pr-notice ${noticeBad ? 'is-warning' : ''}">${glyph(noticeBad ? 'clock' : 'check')}<span>${esc(notice)}</span><button type="button" data-pr-dismiss ${focusData('dismiss-notice')} aria-label="Dismiss update">×</button></div>` : ''}<div class="pr-panel" role="tabpanel" id="${uid}-panel" aria-labelledby="${uid}-tab-${active}" tabindex="0">${active === 'work' ? work() : active === 'pace' ? pace() : record()}</div>`;
    container.scrollTop = scroll;
    if (previousFocus) {
      const el = [...root.querySelectorAll<HTMLElement>('[data-pr-focus]')].find(
        (el) => el.dataset.prFocus === previousFocus && !(el as HTMLButtonElement).disabled,
      );
      if (el) el.focus({ preventScroll: true });
      else if (notice)
        root.querySelector<HTMLElement>('[data-pr-dismiss]')?.focus({ preventScroll: true });
      else root.querySelector<HTMLElement>('[role="tabpanel"]')?.focus({ preventScroll: true });
    }
  }
  function onClick(event: MouseEvent): void {
    const button = (event.target as Element)?.closest<HTMLButtonElement>('button');
    if (!button || !root.contains(button) || button.disabled || disposed) return;
    if (button.dataset.prTab) {
      active = button.dataset.prTab as PressureTab;
      notice = '';
      liveRegion.clear();
      container.scrollTop = 0;
      render(`tab-${active}`);
      return;
    }
    if (button.hasAttribute('data-pr-dismiss')) {
      notice = '';
      liveRegion.clear();
      render(`tab-${active}`);
      return;
    }
    actions.get(button.dataset.prAction || '')?.();
  }
  function onKeydown(event: KeyboardEvent): void {
    if (
      (event.target as HTMLElement).getAttribute('role') !== 'tab' ||
      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const tabs: PressureTab[] = ['work', 'pace', 'record'];
    const current = tabs.indexOf(active);
    active =
      event.key === 'Home'
        ? 'work'
        : event.key === 'End'
          ? 'record'
          : tabs[(current + (event.key === 'ArrowRight' ? 1 : 2)) % tabs.length];
    notice = '';
    liveRegion.clear();
    container.scrollTop = 0;
    render(`tab-${active}`);
  }
  bridge.sync();
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeydown);
  render();
  return () => {
    if (disposed) return;
    disposed = true;
    liveRegion.destroy();
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKeydown);
    container.classList.remove('pr-host');
    modal?.classList.remove('pr-modal');
    root.remove();
  };
}
