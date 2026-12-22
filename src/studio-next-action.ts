import type { StudioSnapshot } from './studio-contract.ts';

export type StudioPulsePanel = 'projects' | 'team' | 'market';

export interface StudioPulseInfo {
  text: string;
  panel: StudioPulsePanel;
  tab?: string;
  urgent: boolean;
  actionable: boolean;
}

export type StudioNextActionTarget =
  | { kind: 'incident'; label: string }
  | { kind: 'story'; label: string; storyId: string }
  | { kind: 'panel'; label: string; panel: StudioPulsePanel; tab?: string };

export function computeStudioPulse(snap: StudioSnapshot, paused = false): StudioPulseInfo | null {
  const s = snap.state;
  const session = s.life?.sessions[0];
  const requests = (s.careers ?? [])
    .filter(
      c => s.workers.some(w => w.id === c.workerId) && c.request && (c.request.status === 'open' || c.request.status === 'promised')
    )
    .sort((a, b) => {
      const dueDiff = a.request!.dueDay - b.request!.dueDay;
      if (dueDiff !== 0) return dueDiff;
      return (a.request!.status === 'promised' ? 0 : 1) - (b.request!.status === 'promised' ? 0 : 1);
    });
  const request = requests[0];
  const returning = s.briefs.find(b => b.returning);
  const flagship = s.briefs.find(b => b.flagship);

  if (session) {
    const names = session.workerIds
      .map(id => s.workers.find(w => w.id === id)?.name)
      .filter(Boolean)
      .join(' & ');
    const activity =
      session.kind === 'training'
        ? 'Skill practice'
        : session.kind === 'mediation'
          ? 'Working things out'
          : session.kind === 'project-review'
            ? 'Client review'
            : 'Client check-in';
    const panel: StudioPulsePanel =
      session.kind === 'project-review' ? 'projects' : session.kind === 'client-care' ? 'market' : 'team';
    const mins = Math.max(0, Math.ceil(session.ends - ((s.day - 1) * 480 + s.minute)));
    return {
      text: `${activity} · ${names} · ${mins} min${paused ? ' · paused' : ''}`,
      panel,
      urgent: false,
      actionable: true,
    };
  }

  if (request?.request) {
    const workerName = s.workers.find(w => w.id === request.workerId)?.name ?? 'Staff';
    const isPromised = request.request.status === 'promised';
    const dueToday = request.request.dueDay <= s.day;
    return {
      text: `${workerName}: ${isPromised ? 'promise due' : 'wants to talk'} · ${dueToday ? 'today' : `day ${request.request.dueDay}`}`,
      panel: 'team',
      tab: 'ambitions',
      urgent: dueToday,
      actionable: true,
    };
  }

  if (returning) {
    return {
      text: `${returning.client} invited you back`,
      panel: 'market',
      urgent: false,
      actionable: false,
    };
  }

  if (flagship) {
    return {
      text: 'A major commission is on the market',
      panel: 'market',
      urgent: false,
      actionable: false,
    };
  }

  return null;
}

export function computeStudioNextAction(
  snap: StudioSnapshot,
  moment: { id: string; title: string } | null,
  paused = false
): StudioNextActionTarget {
  const s = snap.state;
  if (s.incident) {
    return { kind: 'incident', label: s.incident.title };
  }

  const scopeHold = snap.activeProjects.find(p => p.production?.change?.status === 'pending');
  if (scopeHold) {
    return { kind: 'panel', label: `Scope decision · ${scopeHold.brief.title}`, panel: 'projects' };
  }

  const milestoneHold = snap.activeProjects.find(
    p =>
      p.production?.stages.some(stage => stage.status === 'approval') &&
      !s.life.sessions.some(session => session.projectId === p.id)
  );
  if (milestoneHold) {
    const approvalStage = milestoneHold.production!.stages.find(stage => stage.status === 'approval')!;
    return { kind: 'panel', label: `Approve ${approvalStage.title} · ${milestoneHold.brief.title}`, panel: 'projects' };
  }

  const readyProject = snap.activeProjects.find(p => p.status === 'review');
  if (readyProject) {
    return { kind: 'panel', label: `Deliver · ${readyProject.brief.title}`, panel: 'projects' };
  }

  const pulse = computeStudioPulse(snap, paused);
  if (pulse?.urgent) {
    return { kind: 'panel', label: pulse.text, panel: pulse.panel, tab: pulse.tab };
  }

  if (moment) {
    return { kind: 'story', label: moment.title, storyId: moment.id };
  }

  if (pulse?.actionable) {
    return { kind: 'panel', label: pulse.text, panel: pulse.panel, tab: pulse.tab };
  }

  const project = snap.activeProjects[0];
  if (project) {
    return { kind: 'panel', label: `Continue · ${project.brief.title}`, panel: 'projects' };
  }

  return { kind: 'panel', label: 'Find the next client', panel: 'market' };
}
