import { createLiveRegion, renderProgressBar } from './a11y-ui';
import type { FloorEngine } from './floor-engine';
import type { FloorPerson, FloorUpgrade } from './floor-state';
import type { Department, OfficeBridge, OfficeCase, OfficePolicy } from './office-contract';
import type {
  PressureBridge,
  PressureDifficulty,
  PressureProjectView,
  ProjectScope,
  WorkApproach,
} from './pressure-contract';
import type { ActionResult, GameState } from './simulation';
import {
  type DailyTaskItem,
  type FloorIncidentItem,
  WorkdayBridge,
  type WorkdaySnapshot,
  type WorkdayTab,
} from './workday-bridge';
import './workday-desk.css';

export type { WorkdayTab };

export interface WorkdayDeskDeps {
  office: OfficeBridge;
  pressure: PressureBridge;
  floor: FloorEngine;
  getState: () => GameState;
  getActionCost: (action: string) => number;
}

export interface WorkdayDeskOptions {
  initialTab?: WorkdayTab;
  onResult: (result: ActionResult) => void;
  onClose: () => void;
  onWorkDaily: (station: string, action: string) => void;
  onWorkProject: (projectId: string, stageId: string, approach: WorkApproach) => void;
  onGoFloor: () => void;
  onTravelDepartment: (department: Department) => void;
  onOpenChat: (npcId: string) => void;
}

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const pct = (value: number): number =>
  Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
const cash = (value: number): string =>
  `${value < 0 ? '−' : ''}$${Math.abs(Math.round(value)).toLocaleString('en-US')}`;
const scopeLabel = (scope: ProjectScope): string =>
  ({ lean: 'Lean scope', full: 'Full scope', bold: 'Bold scope' })[scope];
const stageStatusLabel = (status: PressureProjectView['stages'][number]['status']): string =>
  ({
    locked: 'Waiting',
    ready: 'Ready',
    rework: 'Needs rework',
    complete: 'Complete',
    delegated: 'In progress',
    waived: 'Out of scope',
  })[status];
const titleCase = (value: string): string =>
  value.replace(/(^|[ _-])\w/g, (s) => s.toUpperCase()).replace(/[_-]/g, ' ');

const ICONS: Record<string, string> = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
};
const svg = (name: keyof typeof ICONS): string =>
  `<svg class="wd-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

let instanceCounter = 0;

/**
 * Unified Workday Desk modal combining Today's Queue, Capacity & Pace, and Team & Office.
 */
export function mountWorkdayDesk(
  container: HTMLElement,
  deps: WorkdayDeskDeps,
  options: WorkdayDeskOptions,
): () => void {
  const uid = `wd-${++instanceCounter}`;
  const bridge = new WorkdayBridge(deps);
  const modal = container.closest('.modal');
  modal?.classList.add('workday-modal');
  container.classList.add('wd-host');

  const root = document.createElement('section');
  root.className = 'wd';
  root.setAttribute('aria-label', 'Workday Desk');
  container.replaceChildren(root);
  const liveRegion = createLiveRegion(container);

  let disposed = false;
  let activeTab: WorkdayTab = options.initialTab || 'queue';
  let notice = '';
  let noticeBad = false;
  let expandedDrawer: string | null = null;
  let floorHelpMode: 'carry' | 'extend' = 'carry';
  const selectedStages = new Map<string, string>();
  const openDetails = new Map<string, boolean>();
  let actions = new Map<string, () => void>();
  let actionCounter = 0;

  const bind = (fn: () => void): string => {
    const id = `a${++actionCounter}`;
    actions.set(id, fn);
    return id;
  };
  const focusAttr = (key: string): string => `data-wd-focus="${esc(key)}"`;

  function runAction(result: ActionResult, focusKey?: string): void {
    if (disposed) return;
    notice = result.message || result.title;
    noticeBad = !result.ok;
    liveRegion.announce(notice);
    options.onResult(result);
    if (!disposed && container.isConnected) render(focusKey);
  }

  function renderFloorCard(inc: FloorIncidentItem): string {
    const drawerId = `floor:${inc.id}`;
    const isExpanded = expandedDrawer === drawerId;
    if (inc.step === 2) floorHelpMode = 'extend';
    const toggleAction = bind(() => {
      expandedDrawer = isExpanded ? null : drawerId;
      render(`floor-help-toggle`);
    });
    const goAction = bind(() => options.onGoFloor());

    const helperCards = inc.helpers
      .map((h) => {
        const budgetAction = bind(() =>
          runAction(
            deps.floor.act({
              type: 'help',
              eventId: inc.id,
              npcId: h.npcId,
              mode: inc.step === 2 ? 'extend' : floorHelpMode,
              payment: 'budget',
            }),
            `floor-help-budget-${h.npcId}`,
          ),
        );
        const favorAction = bind(() =>
          runAction(
            deps.floor.act({
              type: 'help',
              eventId: inc.id,
              npcId: h.npcId,
              mode: inc.step === 2 ? 'extend' : floorHelpMode,
              payment: 'favor',
            }),
            `floor-help-favor-${h.npcId}`,
          ),
        );
        return `<div class="wd-colleague-option">
          <div>
            <div class="wd-colleague-option-head">
              <strong>${esc(h.name)}</strong>
              <span class="wd-colleague-option-cost wd-tabular">$${h.budgetCost} / Favor</span>
            </div>
            <div class="wd-colleague-option-meta wd-tabular">
              <span>${pct(h.workload)}% workload</span><span>·</span><span>Trust ${h.trust}</span><span>·</span><span>${h.minutes} min</span>
            </div>
            ${h.reason ? `<p class="wd-reason">${esc(h.reason)}</p>` : ''}
          </div>
          <div class="wd-helper-btns">
            <button type="button" class="wd-btn wd-btn-sm" data-wd-action="${budgetAction}" ${focusAttr(`floor-help-budget-${h.npcId}`)}${h.available && h.budgetAvailable ? '' : ' disabled'}>Budget · $${h.budgetCost}</button>
            <button type="button" class="wd-btn wd-btn-sm" data-wd-action="${favorAction}" ${focusAttr(`floor-help-favor-${h.npcId}`)}${h.available ? '' : ' disabled'}>Ask favor</button>
          </div>
        </div>`;
      })
      .join('');

    const modeCarryAction = bind(() => {
      floorHelpMode = 'carry';
      render('floor-mode-carry');
    });
    const modeExtendAction = bind(() => {
      floorHelpMode = 'extend';
      render('floor-mode-extend');
    });

    return `<article class="wd-card ${isExpanded ? 'is-expanded' : ''}">
      <div class="wd-card-top">
        <div class="wd-card-info">
          <span class="wd-pill is-urgent wd-tabular">${inc.remaining} min left</span>
          <h3>${esc(inc.title)} · Step ${inc.step + 1}/3</h3>
          <p class="wd-card-sub wd-tabular">${esc(inc.speaker)} needs a hand · Reliability ${inc.serviceHealth}% · ${esc(inc.instruction)}</p>
          ${inc.assistant ? `<p class="wd-card-sub wd-tabular">${esc(inc.assistant.name)} is helping (${inc.assistant.remaining} min until handover).</p>` : ''}
        </div>
        <div class="wd-card-actions">
          <button type="button" class="wd-btn" aria-expanded="${isExpanded}" data-wd-action="${toggleAction}" ${focusAttr('floor-help-toggle')}>
            <span>Ask for help</span>${svg(isExpanded ? 'up' : 'down')}
          </button>
          <button type="button" class="wd-btn wd-btn-primary" data-wd-action="${goAction}" ${focusAttr('floor-go')}>Go to station</button>
        </div>
      </div>
      ${
        isExpanded
          ? `<div class="wd-drawer">
              <div class="wd-drawer-head">
                <span>Request floor backup (needs 40 trust · favor costs −3 closeness, −1 trust)</span>
                <span class="wd-tabular">Est. 12 min</span>
              </div>
              <div class="wd-mode-toggle" role="group" aria-label="Kind of floor help">
                ${inc.step < 2 ? `<button type="button" aria-pressed="${floorHelpMode === 'carry'}" data-wd-action="${modeCarryAction}" ${focusAttr('floor-mode-carry')}>Handle next handover</button>` : ''}
                <button type="button" aria-pressed="${floorHelpMode === 'extend' || inc.step === 2}" data-wd-action="${modeExtendAction}" ${focusAttr('floor-mode-extend')}>Buy 35 more minutes</button>
              </div>
              <div class="wd-drawer-grid">${helperCards}</div>
            </div>`
          : ''
      }
    </article>`;
  }

  function renderCommissionCard(snap: WorkdaySnapshot, project: PressureProjectView): string {
    const coworkerMap = new Map(snap.coworkers.map((c) => [c.id, c]));
    const chosenId = selectedStages.get(project.id);
    const stage =
      project.stages.find((s) => s.id === chosenId) ||
      project.stages.find((s) => s.status === 'rework') ||
      project.stages.find((s) => s.status === 'ready') ||
      project.stages.find((s) => s.status === 'delegated') ||
      project.stages.find((s) => s.status === 'locked') ||
      project.stages[0];
    if (stage) selectedStages.set(project.id, stage.id);

    const stageIdx = stage ? project.stages.indexOf(stage) : 0;
    const canWorkStage = !!stage && (stage.status === 'ready' || stage.status === 'rework');
    const workDrawerId = `proj-work:${project.id}:${stage?.id ?? ''}`;
    const delegateDrawerId = `proj-delegate:${project.id}:${stage?.id ?? ''}`;
    const isWorkOpen = expandedDrawer === workDrawerId;
    const isDelegateOpen = expandedDrawer === delegateDrawerId;
    const activeJob = stage
      ? snap.pressure.jobs.find(
          (j) => j.projectId === project.id && j.stageId === stage.id && j.status === 'working',
        )
      : undefined;

    const workToggleAction = bind(() => {
      expandedDrawer = isWorkOpen ? null : workDrawerId;
      render(`proj-work-toggle-${project.id}`);
    });
    const delegateToggleAction = bind(() => {
      expandedDrawer = isDelegateOpen ? null : delegateDrawerId;
      render(`proj-del-toggle-${project.id}`);
    });

    const deliverChoice = project.choices.find((c) => c.id === 'deliver');
    const deliverAction = bind(() =>
      runAction(
        deps.pressure.act({ type: 'deliver', projectId: project.id }),
        `proj-deliver-${project.id}`,
      ),
    );

    const stagePills = project.stages
      .map((s, i) => {
        const selectAction = bind(() => {
          selectedStages.set(project.id, s.id);
          expandedDrawer = null;
          render(`proj-stage-${project.id}-${s.id}`);
        });
        return `<button type="button" class="wd-stage-pill ${stage?.id === s.id ? 'is-selected' : ''} ${s.status === 'complete' || s.status === 'waived' ? 'is-complete' : ''}" aria-pressed="${stage?.id === s.id}" data-wd-action="${selectAction}" ${focusAttr(`proj-stage-${project.id}-${s.id}`)}>
          <span class="wd-tabular">${i + 1}. ${esc(s.title)}</span>
          <small>· ${esc(stageStatusLabel(s.status))}</small>
        </button>`;
      })
      .join('');

    const approachesHTML =
      stage && isWorkOpen
        ? `<div class="wd-drawer">
            <div class="wd-drawer-head">
              <span>Choose how to work ${esc(stage.title)}</span>
              <span class="wd-tabular">Required quality ${pct(stage.requiredQuality * 100)}%</span>
            </div>
            <div class="wd-approaches">
              ${stage.approaches
                .map((a) => {
                  const act = bind(() => options.onWorkProject(project.id, stage.id, a.id));
                  return `<div class="wd-approach">
                    <div>
                      <h4>${esc(a.label)} · ${Math.ceil(a.minutes)} min</h4>
                      <p>${esc(a.detail)}</p>
                      ${a.disabled && a.reason ? `<p class="wd-reason">${esc(a.reason)}</p>` : ''}
                    </div>
                    <button type="button" class="wd-btn wd-btn-sm ${a.id === 'focused' ? 'wd-btn-primary' : ''}" data-wd-action="${act}" ${focusAttr(`proj-approach-${project.id}-${a.id}`)}${a.disabled ? ' disabled' : ''}>
                      ${stage.status === 'rework' ? 'Rework' : 'Start'} · ${esc(a.label)}
                    </button>
                  </div>`;
                })
                .join('')}
            </div>
          </div>`
        : '';

    const delegationHTML =
      stage && isDelegateOpen
        ? `<div class="wd-drawer">
            <div class="wd-drawer-head">
              <span>Select a colleague for Stage ${stageIdx + 1}</span>
              <span class="wd-tabular">Team budget ${cash(snap.office.management.budget)}</span>
            </div>
            <div class="wd-drawer-grid">
              ${stage.delegation
                .map((person) => {
                  const cw = coworkerMap.get(person.npcId);
                  const act = bind(() =>
                    runAction(
                      deps.pressure.act({
                        type: 'delegate',
                        projectId: project.id,
                        stageId: stage.id,
                        npcId: person.npcId,
                      }),
                      `proj-del-${project.id}-${person.npcId}`,
                    ),
                  );
                  return `<div class="wd-colleague-option">
                    <div>
                      <div class="wd-colleague-option-head">
                        <strong>${esc(person.name)}</strong>
                        <span class="wd-colleague-option-cost wd-tabular">${cash(person.cost)}</span>
                      </div>
                      <div class="wd-colleague-option-meta wd-tabular">
                        <span>${pct(cw?.workload ?? 50)}% workload</span><span>·</span><span>Trust ${pct(cw?.trust ?? 0)}</span><span>·</span><span>${Math.ceil(person.minutes)} min</span>
                      </div>
                      <p class="wd-colleague-option-quality wd-tabular">Expected ${pct(person.quality * 100)}% quality</p>
                      ${!person.available && person.reason ? `<p class="wd-reason">${esc(person.reason)}</p>` : ''}
                    </div>
                    <button type="button" class="wd-btn wd-btn-sm wd-btn-full" data-wd-action="${act}" ${focusAttr(`proj-del-${project.id}-${person.npcId}`)}${person.available ? '' : ' disabled'}>
                      Ask ${esc(person.name.split(' ')[0])}
                    </button>
                  </div>`;
                })
                .join('')}
            </div>
          </div>`
        : '';

    const setbackHTML =
      project.setback.status === 'active'
        ? `<div class="wd-setback">
            <span class="wd-kicker">Project setback · decision needed</span>
            <h4>${esc(project.setback.title)}</h4>
            <p>${esc(project.setback.detail)}</p>
            <div class="wd-choice-list">
              ${project.setback.choices
                .map((c) => {
                  const choiceId = c.id as 'verify' | 'specialist' | 'cut';
                  const act = bind(() =>
                    runAction(
                      deps.pressure.act({
                        type: 'resolve',
                        projectId: project.id,
                        choice: choiceId,
                      }),
                      `proj-setback-${project.id}-${choiceId}`,
                    ),
                  );
                  return `<button type="button" class="wd-choice-btn" data-wd-action="${act}" ${focusAttr(`proj-setback-${project.id}-${choiceId}`)}${c.disabled ? ' disabled' : ''}>
                    <strong>${esc(c.label)}</strong>
                    <small>${esc(c.detail)}</small>
                    ${c.disabled && c.reason ? `<em>${esc(c.reason)}</em>` : ''}
                  </button>`;
                })
                .join('')}
            </div>
          </div>`
        : '';

    const adjustmentButtons = (['review', 'extend', 'escalate'] as const)
      .map((id) => {
        const ch = project.choices.find((c) => c.id === id);
        if (!ch) return '';
        const act = bind(() =>
          runAction(
            deps.pressure.act({ type: id, projectId: project.id }),
            `proj-${id}-${project.id}`,
          ),
        );
        return `<button type="button" class="wd-choice-btn" data-wd-action="${act}" ${focusAttr(`proj-${id}-${project.id}`)}${ch.disabled ? ' disabled' : ''}>
          <strong>${esc(ch.label)}</strong>
          <small>${esc(ch.detail)}</small>
          ${ch.disabled && ch.reason ? `<em>${esc(ch.reason)}</em>` : ''}
        </button>`;
      })
      .join('');

    const scopeButtons = project.scopeChoices
      .map((ch) => {
        const scope = ch.id as ProjectScope;
        const act = bind(() =>
          runAction(
            deps.pressure.act({ type: 'scope', projectId: project.id, scope }),
            `proj-scope-${project.id}-${scope}`,
          ),
        );
        return `<button type="button" class="wd-choice-btn" data-wd-action="${act}" ${focusAttr(`proj-scope-${project.id}-${scope}`)}${ch.disabled ? ' disabled' : ''}>
          <strong>${esc(ch.label)}</strong>
          <small>${esc(ch.detail)}</small>
          ${ch.disabled && ch.reason ? `<em>${esc(ch.reason)}</em>` : ''}
        </button>`;
      })
      .join('');

    const detailsKey = `proj-adj-${project.id}`;
    return `<article class="wd-card ${isWorkOpen || isDelegateOpen ? 'is-expanded' : ''}">
      <div class="wd-card-top">
        <div class="wd-card-info">
          <span class="wd-pill">${esc(project.title)} · ${esc(scopeLabel(project.scope))}</span>
          <h3>${project.deliverable ? 'Ready to deliver' : stage ? `Stage ${stageIdx + 1}: ${esc(stage.title)}` : esc(project.title)}</h3>
          <p class="wd-card-sub wd-tabular">
            Required quality ${pct(project.qualityTarget * 100)}% · Deadline ${esc(project.deadline)} · Fee ${cash(project.reward)}${project.debt > 0 ? ` · ${project.debt} correction pts` : ''}
          </p>
          ${activeJob ? `<p class="wd-card-sub wd-tabular">${esc(activeJob.npcName)} is working on this stage (due ${esc(activeJob.due)}, expected ${pct(activeJob.quality * 100)}% quality).</p>` : ''}
          ${stage && !canWorkStage && stage.reason && !project.deliverable ? `<p class="wd-reason">${esc(stage.reason)}</p>` : ''}
        </div>
        <div class="wd-card-actions">
          ${
            project.deliverable && deliverChoice
              ? `<button type="button" class="wd-btn wd-btn-primary" data-wd-action="${deliverAction}" ${focusAttr(`proj-deliver-${project.id}`)}${deliverChoice.disabled ? ' disabled' : ''}>Deliver · ${cash(project.reward)}</button>`
              : canWorkStage
                ? `<button type="button" class="wd-btn" aria-expanded="${isWorkOpen}" data-wd-action="${workToggleAction}" ${focusAttr(`proj-work-toggle-${project.id}`)}>Work stage</button>
                   <button type="button" class="wd-btn wd-btn-primary" aria-expanded="${isDelegateOpen}" data-wd-action="${delegateToggleAction}" ${focusAttr(`proj-del-toggle-${project.id}`)}>
                     <span>Delegate</span>${svg(isDelegateOpen ? 'up' : 'down')}
                   </button>`
                : ''
          }
        </div>
      </div>
      <div class="wd-stage-strip" role="group" aria-label="Commission stages">${stagePills}</div>
      ${setbackHTML}
      ${approachesHTML}
      ${delegationHTML}
      <details class="wd-details" data-wd-details="${esc(detailsKey)}"${openDetails.get(detailsKey) ? ' open' : ''}>
        <summary>Review quality, scope &amp; deadline</summary>
        <div class="wd-details-body">
          <div class="wd-choice-list">${adjustmentButtons}</div>
          <span class="wd-kicker">Scope options (current: ${esc(scopeLabel(project.scope))})</span>
          <div class="wd-choice-list">${scopeButtons}</div>
        </div>
      </details>
    </article>`;
  }

  function renderDailyTaskRow(snap: WorkdaySnapshot, task: DailyTaskItem): string {
    const drawerId = `task-delegate:${task.id}`;
    const isExpanded = expandedDrawer === drawerId;
    const goAction = bind(() => options.onWorkDaily(task.station, task.action));
    const toggleAction = bind(() => {
      expandedDrawer = isExpanded ? null : drawerId;
      render(`task-del-toggle-${task.id}`);
    });

    const delegateDrawer = isExpanded
      ? `<div class="wd-compact-drawer">
          <div class="wd-drawer">
            <div class="wd-drawer-head">
              <span>Delegate ${esc(task.title)} · 6 min handover + $12 team budget</span>
              <span class="wd-tabular">${snap.delegationsUsed}/${snap.delegationCap} used</span>
            </div>
            ${task.delegationLockedReason ? `<p class="wd-reason">${esc(task.delegationLockedReason)}</p>` : ''}
            <div class="wd-drawer-grid">
              ${task.delegationOptions
                .map((opt) => {
                  const act = bind(() =>
                    runAction(
                      deps.office.act({ type: 'delegate', taskId: task.id, npcId: opt.npcId }),
                      `task-del-${task.id}-${opt.npcId}`,
                    ),
                  );
                  return `<div class="wd-colleague-option">
                    <div>
                      <div class="wd-colleague-option-head">
                        <strong>${esc(opt.name)}</strong>
                        <span class="wd-colleague-option-cost wd-tabular">${cash(opt.cost)}</span>
                      </div>
                      <div class="wd-colleague-option-meta wd-tabular">
                        <span>${pct(opt.workload)}% workload</span><span>·</span><span>Trust ${pct(opt.trust)}</span><span>·</span><span>${opt.minutes} min</span>
                      </div>
                      <p class="wd-colleague-option-quality wd-tabular">Expected ${pct(opt.quality * 100)}% quality</p>
                      ${!opt.available && opt.reason ? `<p class="wd-reason">${esc(opt.reason)}</p>` : ''}
                    </div>
                    <button type="button" class="wd-btn wd-btn-sm wd-btn-full" data-wd-action="${act}" ${focusAttr(`task-del-${task.id}-${opt.npcId}`)}${opt.available ? '' : ' disabled'}>
                      Ask ${esc(opt.name.split(' ')[0])}
                    </button>
                  </div>`;
                })
                .join('')}
            </div>
          </div>
        </div>`
      : '';

    return `<div class="wd-compact-item">
      <div class="wd-compact-row">
        <div class="wd-compact-main ${task.done ? 'is-done' : ''}">
          <span class="wd-tabular">${esc(task.title)} · ${task.minutes} min · ${esc(task.stationName)}</span>
          ${task.delegated ? `<span class="wd-compact-sub">With ${esc(task.delegatedTo || 'team')} · Due ${esc(task.delegatedDue || '')}</span>` : ''}
        </div>
        <div class="wd-card-actions">
          ${
            task.done
              ? '<span class="wd-pill is-done">Done</span>'
              : task.delegated
                ? '<span class="wd-pill">Delegated</span>'
                : `${
                    task.canDelegate
                      ? `<button type="button" class="wd-btn wd-btn-sm" aria-expanded="${isExpanded}" data-wd-action="${toggleAction}" ${focusAttr(`task-del-toggle-${task.id}`)}>
                          <span>Delegate</span>${svg(isExpanded ? 'up' : 'down')}
                        </button>`
                      : ''
                  }
                  <button type="button" class="wd-btn wd-btn-sm" data-wd-action="${goAction}" ${focusAttr(`task-go-${task.id}`)}${task.canWork ? '' : ' disabled'}>Go</button>`
          }
        </div>
      </div>
      ${delegateDrawer}
    </div>`;
  }

  function renderCaseRow(snap: WorkdaySnapshot, item: OfficeCase): string {
    const drawerId = `case:${item.id}`;
    const isExpanded = expandedDrawer === drawerId;
    const toggleAction = bind(() => {
      expandedDrawer = isExpanded ? null : drawerId;
      render(`case-toggle-${item.id}`);
    });
    const travelAction = bind(() => options.onTravelDepartment(item.department));

    return `<div class="wd-compact-item">
      <div class="wd-compact-row">
        <div class="wd-compact-main">
          <span class="wd-tabular">Live situation: ${esc(item.title)} · ${esc(item.deadline)}</span>
          <span class="wd-compact-sub">${esc(titleCase(item.department))} · Reply before ${esc(item.deadline)}</span>
        </div>
        <div class="wd-card-actions">
          <button type="button" class="wd-btn wd-btn-sm" aria-expanded="${isExpanded}" data-wd-action="${toggleAction}" ${focusAttr(`case-toggle-${item.id}`)}>
            ${isExpanded ? 'Close' : 'Review'}
          </button>
        </div>
      </div>
      ${
        isExpanded
          ? `<div class="wd-compact-drawer">
              <div class="wd-drawer">
                <p class="wd-card-sub">${esc(item.summary)}</p>
                ${
                  snap.department !== item.department && snap.phase === 'office'
                    ? `<button type="button" class="wd-btn wd-btn-sm" data-wd-action="${travelAction}" ${focusAttr(`case-travel-${item.id}`)}>Visit ${esc(titleCase(item.department))} ${svg('arrow')}</button>`
                    : ''
                }
                <div class="wd-choice-list">
                  ${item.choices
                    .map((ch) => {
                      const act = bind(() =>
                        runAction(
                          deps.office.act({ type: 'case', id: item.id, choice: ch.id }),
                          `case-choice-${item.id}-${ch.id}`,
                        ),
                      );
                      return `<button type="button" class="wd-choice-btn" data-wd-action="${act}" ${focusAttr(`case-choice-${item.id}-${ch.id}`)}${ch.disabled ? ' disabled' : ''}>
                        <strong>${esc(ch.label)}</strong>
                        <small>${esc(ch.detail)}</small>
                        ${ch.disabled && ch.reason ? `<em>${esc(ch.reason)}</em>` : ''}
                      </button>`;
                    })
                    .join('')}
                </div>
              </div>
            </div>`
          : ''
      }
    </div>`;
  }

  function renderQualityList(snap: WorkdaySnapshot): string {
    const q = snap.quality;
    const focusText =
      q.focusBonus > 0
        ? `+8% (${q.focusRemaining} left)`
        : q.focusScheduled
          ? 'Used today'
          : '+8% (ready)';
    return `<ul class="wd-kv-list wd-tabular">
      <li>
        <span>Fatigue penalty</span>
        <span class="${q.fatiguePenalty > 0 ? 'wd-val-warn' : ''}">${q.fatiguePenalty > 0 ? `−${Math.round(q.fatiguePenalty * 100)}%` : '0%'}</span>
      </li>
      ${
        snap.equipmentKnown || q.floorPenalty > 0
          ? `<li>
              <span>Office reliability</span>
              <span class="${q.floorPenalty > 0 ? 'wd-val-warn' : ''}">${q.floorPenalty > 0 ? `−${Math.round(q.floorPenalty * 100)}%` : '0%'}</span>
            </li>`
          : ''
      }
      ${
        q.needsPenalty > 0
          ? `<li>
              <span>Wellbeing needs</span>
              <span class="wd-val-warn">−${Math.round(q.needsPenalty * 100)}%</span>
            </li>`
          : ''
      }
      ${
        q.policyBonus > 0
          ? `<li>
              <span>Careful craft policy</span>
              <span class="wd-val-good">+${Math.round(q.policyBonus * 100)}%</span>
            </li>`
          : ''
      }
      <li>
        <span>Focus bonus</span>
        <span class="wd-val-good">${focusText}</span>
      </li>
    </ul>`;
  }

  function renderPaceButtons(snap: WorkdaySnapshot, compact: boolean): string {
    const selectedPace = snap.pressure.pendingDifficulty || snap.pressure.difficulty;
    if (compact) {
      return `<div class="wd-segmented" role="group" aria-label="Office pace">
        ${snap.pressure.difficulties
          .map((mode) => {
            const act = bind(() =>
              runAction(
                deps.pressure.act({ type: 'difficulty', difficulty: mode.id }),
                `rail-pace-${mode.id}`,
              ),
            );
            const isSelected = selectedPace === mode.id;
            return `<button type="button" class="${isSelected ? 'is-selected' : ''}" aria-pressed="${isSelected}" data-wd-action="${act}" ${focusAttr(`rail-pace-${mode.id}`)}>${esc(mode.label)}</button>`;
          })
          .join('')}
      </div>`;
    }
    return `<div class="wd-pace-cards" role="group" aria-label="Office pace">
      ${snap.pressure.difficulties
        .map((mode) => {
          const act = bind(() =>
            runAction(
              deps.pressure.act({ type: 'difficulty', difficulty: mode.id }),
              `cap-pace-${mode.id}`,
            ),
          );
          const isSelected = selectedPace === mode.id;
          const stateLabel =
            snap.pressure.pendingDifficulty === mode.id
              ? 'Queued for next shift'
              : snap.pressure.difficulty === mode.id
                ? 'Current pace'
                : 'Choose this pace';
          return `<button type="button" class="wd-pace-card ${isSelected ? 'is-selected' : ''}" aria-pressed="${isSelected}" data-wd-action="${act}" ${focusAttr(`cap-pace-${mode.id}`)}>
            <span class="wd-kicker">${stateLabel}</span>
            <strong>${esc(mode.label)}</strong>
            <small>${esc(mode.detail)}</small>
          </button>`;
        })
        .join('')}
    </div>`;
  }

  function renderSidebar(snap: WorkdaySnapshot): string {
    const cap = snap.capacity;
    const focusAction = bind(() => runAction(deps.office.act({ type: 'focus' }), 'rail-focus'));
    const focusDisabled = snap.office.focusScheduled || snap.phase !== 'office';
    const paceNote = snap.pressure.pendingDifficulty
      ? `${titleCase(snap.pressure.pendingDifficulty)} queued for next shift.`
      : 'Changes take effect next shift. Available from Day 1.';

    return `<aside class="wd-rail" aria-label="Shift capacity and pace">
      <div class="wd-rail-block">
        <h2 class="wd-rail-title">Shift capacity &amp; pace</h2>
        <div>
          <div class="wd-bar-track" role="progressbar" aria-label="Shift capacity utilization" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${cap.utilizationPct}">
            <div class="wd-bar-fill ${cap.overloaded ? 'is-overloaded' : ''}" style="width:${cap.utilizationPct}%"></div>
          </div>
          <p class="wd-capacity-caption wd-tabular ${cap.overloaded ? 'is-overloaded' : ''}" style="margin-top:8px">
            Available ${cap.availableMinutes} min · Committed ${cap.committedMinutes} min · ${cap.overloaded ? `Over by ${Math.abs(cap.bufferMinutes)} min` : `${cap.bufferMinutes} min buffer`}
          </p>
        </div>

        <div class="wd-quality-box">
          <h3>Work quality impact</h3>
          ${renderQualityList(snap)}
          ${snap.quality.needsReasons.length ? `<p class="wd-fine">${esc(snap.quality.needsReasons.join(' · '))}</p>` : ''}
          <button type="button" class="wd-btn wd-btn-primary wd-btn-full wd-tabular" data-wd-action="${focusAction}" ${focusAttr('rail-focus')}${focusDisabled ? ' disabled' : ''}>
            ${snap.office.focusScheduled ? 'Focus scheduled' : 'Schedule focus · 5 min'}
          </button>
        </div>
      </div>

      <div class="wd-pace-box">
        <h3>Office pace</h3>
        ${renderPaceButtons(snap, true)}
        <p class="wd-fine">${esc(paceNote)}</p>
      </div>
    </aside>`;
  }

  function renderQueueTab(snap: WorkdaySnapshot): string {
    const urgentCount = (snap.floorIncident ? 1 : 0) + snap.activeCommissions.length;
    const openDaily = snap.dailyTasks.filter((t) => !t.done && !t.delegated);
    const otherDaily = snap.dailyTasks.filter((t) => t.done || t.delegated);
    const dailyAndCasesCount = openDaily.length + snap.openCases.length;

    const stretchOffer =
      snap.contractsKnown &&
      snap.pressure.active &&
      !snap.pressure.projects.some((p) => p.stretch) &&
      snap.pressure.stretchOffer.title;
    const acceptStretchAction = bind(() =>
      runAction(deps.pressure.act({ type: 'acceptStretch' }), 'accept-stretch'),
    );

    return `<div class="wd-split">
      <div class="wd-queue-col">
        ${
          urgentCount > 0 || stretchOffer
            ? `<section class="wd-section">
                <div class="wd-section-head">
                  <h2>Active &amp; urgent</h2>
                  <span class="wd-section-count wd-tabular">${urgentCount} ${urgentCount === 1 ? 'item' : 'items'}</span>
                </div>
                ${snap.floorIncident ? renderFloorCard(snap.floorIncident) : ''}
                ${snap.activeCommissions.map((p) => renderCommissionCard(snap, p)).join('')}
                ${
                  stretchOffer
                    ? `<details class="wd-card" data-wd-details="stretch-offer"${openDetails.get('stretch-offer') ? ' open' : ''}>
                        <summary style="cursor:pointer;font-weight:600;color:var(--wd-primary)">Optional stretch commission · ${esc(snap.pressure.stretchOffer.title)}</summary>
                        <div class="wd-details-body">
                          <p class="wd-card-sub">${esc(snap.pressure.stretchOffer.detail)}</p>
                          ${!snap.pressure.stretchOffer.available && snap.pressure.stretchOffer.reason ? `<p class="wd-reason">${esc(snap.pressure.stretchOffer.reason)}</p>` : ''}
                          <button type="button" class="wd-btn wd-btn-primary" data-wd-action="${acceptStretchAction}" ${focusAttr('accept-stretch')}${snap.pressure.stretchOffer.available ? '' : ' disabled'}>Take the stretch commission</button>
                        </div>
                      </details>`
                    : ''
                }
              </section>`
            : ''
        }

        <section class="wd-section">
          <div class="wd-section-head">
            <h2>Daily tasks &amp; situations</h2>
            <span class="wd-section-count wd-tabular">${dailyAndCasesCount} open</span>
          </div>
          ${
            snap.dailyTasks.length || snap.openCases.length
              ? `<div class="wd-compact-list">
                  ${openDaily.map((t) => renderDailyTaskRow(snap, t)).join('')}
                  ${snap.openCases.map((c) => renderCaseRow(snap, c)).join('')}
                  ${otherDaily.map((t) => renderDailyTaskRow(snap, t)).join('')}
                </div>`
              : `<div class="wd-empty"><h3>Your queue is clear.</h3><p>Take a breather, talk with colleagues, or clock out when you are ready.</p></div>`
          }
        </section>
      </div>
      ${renderSidebar(snap)}
    </div>`;
  }

  function renderCapacityTab(snap: WorkdaySnapshot): string {
    const cap = snap.capacity;
    const focusAction = bind(() => runAction(deps.office.act({ type: 'focus' }), 'cap-focus'));
    const focusDisabled = snap.office.focusScheduled || snap.phase !== 'office';
    const paceNote = snap.pressure.pendingDifficulty
      ? `${titleCase(snap.pressure.pendingDifficulty)} is queued for the next shift. Existing commissions retain their agreed terms.`
      : 'Changes take effect next shift. Available from Day 1. Existing commissions retain their agreed terms.';

    return `<div class="wd-page">
      <div class="wd-two-col">
        <section class="wd-card">
          <span class="wd-kicker">Combined shift forecast · Until 17:00</span>
          <h3>${cap.overloaded ? 'This shift is overbooked.' : 'Know what fits before 17:00.'}</h3>
          <div class="wd-bar-track" role="progressbar" aria-label="Shift capacity utilization" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${cap.utilizationPct}">
            <div class="wd-bar-fill ${cap.overloaded ? 'is-overloaded' : ''}" style="width:${cap.utilizationPct}%"></div>
          </div>
          <p class="wd-capacity-caption wd-tabular ${cap.overloaded ? 'is-overloaded' : ''}">
            Available ${cap.availableMinutes} min · Committed ${cap.committedMinutes} min · ${cap.overloaded ? `Over capacity by ${Math.abs(cap.bufferMinutes)} min` : `${cap.bufferMinutes} min buffer`}
          </p>
          <ul class="wd-kv-list wd-tabular">
            <li><span>Time until 17:00</span><strong>${cap.rawAvailableMinutes} min</strong></li>
            <li><span>Calendar commitments</span><strong>−${cap.calendarReservedMinutes} min</strong></li>
            <li><span>Open daily tasks</span><strong>${cap.dailyTaskMinutes} min</strong></li>
            ${snap.contractsKnown ? `<li><span>Client commissions (today’s share)</span><strong>${cap.commissionMinutes} min</strong></li>` : ''}
            ${snap.equipmentKnown ? `<li><span>Active floor repair</span><strong>${cap.floorRepairMinutes} min</strong></li>` : ''}
          </ul>
        </section>

        <section class="wd-card">
          <span class="wd-kicker">Combined work quality impact</span>
          <h3>Why quality rises or drops</h3>
          ${renderQualityList(snap)}
          ${snap.quality.needsReasons.length ? `<p class="wd-fine">${esc(snap.quality.needsReasons.join(' · '))}</p>` : '<p class="wd-fine">Your energy, fullness, calm and social needs are steady.</p>'}
          <button type="button" class="wd-btn wd-btn-primary wd-btn-full wd-tabular" data-wd-action="${focusAction}" ${focusAttr('cap-focus')}${focusDisabled ? ' disabled' : ''}>
            ${snap.office.focusScheduled ? 'Focus already protected' : 'Schedule focus · 5 min'}
          </button>
          <p class="wd-fine">Protecting a focus block gives your next two self-completed assignments an 8% quality bonus.</p>
        </section>
      </div>

      <div class="wd-three-col">
        <article class="wd-metric-card ${snap.quality.fatiguePenalty > 0 ? 'is-warn' : ''}">
          <span class="wd-kicker">Accumulated fatigue</span>
          <strong class="wd-tabular">${snap.pressure.fatigue} / 100</strong>
          <p class="wd-fine">${esc(snap.pressure.recovery)}</p>
        </article>
        ${
          snap.equipmentKnown
            ? `<article class="wd-metric-card ${snap.quality.floorPenalty > 0 ? 'is-warn' : ''}">
                <span class="wd-kicker">Office reliability</span>
                <strong class="wd-tabular">${snap.floor.serviceHealth}%</strong>
                <p class="wd-fine">${snap.floor.successes} restored · ${snap.floor.servicePoints} service pts</p>
              </article>`
            : ''
        }
        ${
          snap.contractsKnown
            ? `<article class="wd-metric-card ${snap.pressure.probation ? 'is-warn' : ''}">
                <span class="wd-kicker">Client standing</span>
                <strong class="wd-tabular">${snap.pressure.standing} / 100</strong>
                <p class="wd-fine">${esc(snap.pressure.standingLabel)}</p>
              </article>`
            : ''
        }
      </div>

      <section class="wd-section">
        <div class="wd-section-head">
          <h2>Office pace</h2>
          <span class="wd-section-count">Difficulty · Available from Day 1</span>
        </div>
        ${renderPaceButtons(snap, false)}
        <p class="wd-fine">${esc(paceNote)}</p>
      </section>

      <section class="wd-section">
        <div class="wd-section-head">
          <h2>Who has what</h2>
          <span class="wd-section-count wd-tabular">${snap.activeAssignments.length} active</span>
        </div>
        ${
          snap.activeAssignments.length
            ? `<ul class="wd-kv-list wd-tabular">
                ${snap.activeAssignments
                  .map(
                    (a) => `<li>
                      <span><strong>${esc(a.npcName)}</strong> · ${esc(a.title)}</span>
                      <span>${esc(a.statusLabel)} · ${esc(a.dueLabel)}${a.quality !== undefined ? ` · ${pct(a.quality * 100)}%` : ''}</span>
                    </li>`,
                  )
                  .join('')}
              </ul>`
            : `<p class="wd-fine">Nobody is currently assigned to a delegated task, commission stage, or floor repair.</p>`
        }
      </section>
    </div>`;
  }

  function renderTeamTab(snap: WorkdaySnapshot): string {
    const m = snap.office.management;
    const negotiateAction = bind(() =>
      runAction(deps.office.act({ type: 'negotiate' }), 'team-negotiate'),
    );
    const policies: { id: OfficePolicy; title: string; detail: string }[] = [
      {
        id: 'balanced',
        title: 'Sustainable pace',
        detail: 'Protect wellbeing and steady delivery.',
      },
      {
        id: 'craft',
        title: 'Careful craft',
        detail: 'Make quality the team’s priority (+4% quality, +10% time).',
      },
      {
        id: 'growth',
        title: 'Ambitious growth',
        detail: 'Pursue stronger commercial results and faster team budget.',
      },
    ];

    return `<div class="wd-page">
      <div class="wd-three-col">
        <article class="wd-metric-card">
          <span class="wd-kicker">Team morale</span>
          <strong class="wd-tabular">${pct(m.morale)} / 100</strong>
          <p class="wd-fine">${esc(m.culture)}</p>
        </article>
        <article class="wd-metric-card">
          <span class="wd-kicker">Client confidence</span>
          <strong class="wd-tabular">${pct(m.clientConfidence)} / 100</strong>
          <p class="wd-fine">Needed for deadline negotiation (35+)</p>
        </article>
        <article class="wd-metric-card">
          <span class="wd-kicker">Team budget</span>
          <strong class="wd-tabular">${cash(m.budget)}</strong>
          <p class="wd-fine">${snap.equipmentKnown ? `Floor service points: ${snap.floor.servicePoints}` : 'Funds delegation & support'}</p>
        </article>
      </div>

      <section class="wd-section">
        <div class="wd-section-head">
          <h2>Colleagues &amp; workload</h2>
          <span class="wd-section-count wd-tabular">${snap.coworkers.filter((c) => c.available).length}/${snap.coworkers.length} available</span>
        </div>
        <div class="wd-team-grid">
          ${snap.coworkers
            .map((c) => {
              const chatAction = bind(() => options.onOpenChat(c.id));
              return `<article class="wd-person-card">
                <div class="wd-person-head">
                  <span class="wd-avatar" style="--wd-avatar:${/^#[\da-f]{3,8}$/i.test(c.color) ? c.color : '#456553'}">${esc(c.name.slice(0, 1))}</span>
                  <div style="flex:1">
                    <h3>${esc(c.name)}</h3>
                    <small>${esc(c.role)} · ${esc(c.activity)}</small>
                  </div>
                  <span class="wd-pill ${c.available ? 'is-done' : 'is-muted'}">${c.available ? 'Available' : 'Busy'}</span>
                </div>
                <p class="wd-fine">${esc(c.personality)}</p>
                <div>
                  <div class="wd-drawer-head wd-tabular" style="margin-bottom:5px">
                    <span>Workload · ${esc(c.mood)}</span>
                    <strong>${pct(c.workload)}%</strong>
                  </div>
                  ${renderProgressBar({
                    label: `${c.name} workload`,
                    value: pct(c.workload),
                    className: 'wd-bar-track',
                    valueText: `${pct(c.workload)}%`,
                  })}
                </div>
                <div class="wd-person-stats wd-tabular">
                  <span>Trust <strong>${pct(c.trust)}</strong></span>
                  <span>Connection <strong>${pct(c.relationship)}</strong></span>
                  <span>Rivalry <strong>${pct(c.rivalry)}</strong></span>
                </div>
                ${c.memories.length ? `<p class="wd-memory-quote">“${esc(c.memories[c.memories.length - 1])}”</p>` : ''}
                <button type="button" class="wd-btn wd-btn-sm" data-wd-action="${chatAction}" ${focusAttr(`team-chat-${c.id}`)}>Open chat ${svg('arrow')}</button>
              </article>`;
            })
            .join('')}
        </div>
      </section>

      <div class="wd-two-col">
        <section class="wd-card">
          <span class="wd-kicker">Office culture policy</span>
          <h3>Set the tone</h3>
          ${
            m.unlocked
              ? `<div class="wd-policy-list">
                  ${policies
                    .map((p) => {
                      const act = bind(() =>
                        runAction(
                          deps.office.act({ type: 'policy', policy: p.id }),
                          `team-policy-${p.id}`,
                        ),
                      );
                      const selected = m.policy === p.id;
                      return `<button type="button" class="wd-policy-btn ${selected ? 'is-selected' : ''}" aria-pressed="${selected}" data-wd-action="${act}" ${focusAttr(`team-policy-${p.id}`)}${snap.phase !== 'office' || selected ? ' disabled' : ''}>
                        <span><strong>${esc(p.title)}</strong><small>${esc(p.detail)}</small></span>
                        ${selected ? svg('check') : ''}
                      </button>`;
                    })
                    .join('')}
                </div>`
              : `<p class="wd-fine">${esc(m.briefing)}</p>`
          }
        </section>

        <section class="wd-card">
          <span class="wd-kicker">Deadline negotiation</span>
          <h3>Give the team realistic room</h3>
          <p class="wd-fine">Extend today’s open office situation by up to 75 minutes. Costs $20 team budget and 10 minutes; requires 35 client confidence.</p>
          <button type="button" class="wd-btn wd-btn-primary" data-wd-action="${negotiateAction}" ${focusAttr('team-negotiate')}${snap.negotiateReason ? ' disabled' : ''}>
            ${m.negotiated ? 'Deadline extended' : 'Negotiate deadline'}
          </button>
          ${snap.negotiateReason ? `<p class="wd-reason">${esc(snap.negotiateReason)}</p>` : ''}
        </section>
      </div>

      ${
        snap.equipmentKnown
          ? `<section class="wd-section">
              <div class="wd-section-head">
                <h2>Permanent floor upgrades</h2>
                <span class="wd-section-count wd-tabular">Tier ${snap.floor.tier}/3 · ${snap.floor.servicePoints} service pts</span>
              </div>
              <div class="wd-upgrade-grid">
                ${snap.floor.upgrades
                  .map((u) => {
                    const act = bind(() =>
                      runAction(
                        deps.floor.act({ type: 'upgrade', id: u.id as FloorUpgrade }),
                        `floor-upgrade-${u.id}`,
                      ),
                    );
                    return `<article class="wd-upgrade-card">
                      <div>
                        <h4>${esc(u.title)}</h4>
                        <p style="margin-top:6px">${esc(u.detail)}</p>
                        ${u.reason ? `<p class="wd-reason" style="margin-top:6px">${esc(u.reason)}</p>` : ''}
                      </div>
                      <button type="button" class="wd-btn wd-btn-sm ${u.available ? 'wd-btn-primary' : ''}" data-wd-action="${act}" ${focusAttr(`floor-upgrade-${u.id}`)}${u.available ? '' : ' disabled'}>
                        ${u.owned ? 'Installed' : 'Install · 2 pts'}
                      </button>
                    </article>`;
                  })
                  .join('')}
              </div>
            </section>`
          : ''
      }
    </div>`;
  }

  function render(focusKey?: string): void {
    if (disposed) return;
    const queueScroll = root.querySelector<HTMLElement>('.wd-queue-col')?.scrollTop ?? 0;
    const pageScroll = root.querySelector<HTMLElement>('.wd-page')?.scrollTop ?? 0;
    for (const el of root.querySelectorAll<HTMLDetailsElement>('details[data-wd-details]')) {
      openDetails.set(el.dataset.wdDetails || '', el.open);
    }
    const previousFocus =
      focusKey ||
      (root.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)?.dataset.wdFocus
        : undefined);

    const snap = bridge.getSnapshot();
    actions = new Map();
    actionCounter = 0;

    const tabs: { id: WorkdayTab; label: string; count?: number }[] = [
      { id: 'queue', label: "Today's Queue", count: snap.openQueueCount },
      { id: 'capacity', label: 'Capacity & Pace' },
      { id: 'team', label: 'Team & Office' },
    ];

    const closeAction = bind(() => options.onClose());
    const dismissAction = bind(() => {
      notice = '';
      liveRegion.clear();
      render(`tab-${activeTab}`);
    });

    root.innerHTML = `<header class="wd-header">
        <div class="wd-header-meta">
          <span class="wd-kicker wd-tabular">DAY ${snap.day} · ${esc(snap.time)} · ${esc(snap.locationLabel)}</span>
          <h1 class="wd-title" id="modal-title">Workday Desk</h1>
        </div>
        <div class="wd-header-end">
          <span class="wd-clock-pill">Clock paused while planning</span>
          <button type="button" class="wd-close" aria-label="Close Workday Desk" data-wd-action="${closeAction}" ${focusAttr('close')}>${svg('close')}</button>
        </div>
      </header>
      <nav class="wd-tabs" role="tablist" aria-label="Workday Desk sections">
        ${tabs
          .map((t) => {
            const tabAct = bind(() => {
              activeTab = t.id;
              notice = '';
              liveRegion.clear();
              render(`tab-${t.id}`);
            });
            const isActive = activeTab === t.id;
            return `<button type="button" role="tab" id="${uid}-tab-${t.id}" aria-controls="${uid}-panel" aria-selected="${isActive}" tabindex="${isActive ? 0 : -1}" class="wd-tab ${isActive ? 'is-active' : ''}" data-wd-tab="${t.id}" data-wd-action="${tabAct}" ${focusAttr(`tab-${t.id}`)}>
              <span>${esc(t.label)}</span>
              ${t.count !== undefined ? `<span class="wd-tab-badge wd-tabular">${t.count}</span>` : ''}
            </button>`;
          })
          .join('')}
      </nav>
      ${
        notice
          ? `<div class="wd-notice ${noticeBad ? 'is-bad' : ''}">
              <span class="wd-notice-body">${svg(noticeBad ? 'clock' : 'check')}<span>${esc(notice)}</span></span>
              <button type="button" class="wd-notice-dismiss" aria-label="Dismiss update" data-wd-action="${dismissAction}" ${focusAttr('dismiss-notice')}>${svg('close')}</button>
            </div>`
          : ''
      }
      <div class="wd-body" role="tabpanel" id="${uid}-panel" aria-labelledby="${uid}-tab-${activeTab}">
        ${activeTab === 'queue' ? renderQueueTab(snap) : activeTab === 'capacity' ? renderCapacityTab(snap) : renderTeamTab(snap)}
      </div>`;

    const nextQueue = root.querySelector<HTMLElement>('.wd-queue-col');
    if (nextQueue) nextQueue.scrollTop = queueScroll;
    const nextPage = root.querySelector<HTMLElement>('.wd-page');
    if (nextPage) nextPage.scrollTop = pageScroll;

    if (previousFocus) {
      const target = [...root.querySelectorAll<HTMLElement>('[data-wd-focus]')].find(
        (el) => el.dataset.wdFocus === previousFocus && !(el as HTMLButtonElement).disabled,
      );
      if (target) target.focus({ preventScroll: true });
      else if (notice)
        root
          .querySelector<HTMLElement>('[data-wd-focus="dismiss-notice"]')
          ?.focus({ preventScroll: true });
      else root.querySelector<HTMLElement>('.wd-tab.is-active')?.focus({ preventScroll: true });
    }
  }

  function handleClick(event: MouseEvent): void {
    if (disposed) return;
    const btn = (event.target as Element)?.closest<HTMLButtonElement>('button[data-wd-action]');
    if (!btn || !root.contains(btn) || btn.disabled) return;
    actions.get(btn.dataset.wdAction || '')?.();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (disposed) return;
    const el = event.target as HTMLElement;
    if (
      el.getAttribute('role') !== 'tab' ||
      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const order: WorkdayTab[] = ['queue', 'capacity', 'team'];
    const idx = order.indexOf(activeTab);
    activeTab =
      event.key === 'Home'
        ? 'queue'
        : event.key === 'End'
          ? 'team'
          : order[(idx + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
    notice = '';
    liveRegion.clear();
    render(`tab-${activeTab}`);
  }

  deps.office.sync();
  deps.pressure.sync();
  deps.floor.sync();
  root.addEventListener('click', handleClick);
  root.addEventListener('keydown', handleKeydown);
  render();

  return () => {
    if (disposed) return;
    disposed = true;
    liveRegion.destroy();
    root.removeEventListener('click', handleClick);
    root.removeEventListener('keydown', handleKeydown);
    container.classList.remove('wd-host');
    modal?.classList.remove('workday-modal');
    root.remove();
  };
}
