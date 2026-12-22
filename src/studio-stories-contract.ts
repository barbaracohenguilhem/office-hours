import type { StudioSkill } from './studio-contract';

export type StudioStoryKind = 'credit' | 'offer' | 'client' | 'mentorship';
export type StudioStoryStatus = 'waiting' | 'decision' | 'resolved';
export type StudioStoryPlace = 'coffee' | 'meeting' | 'desk' | 'entrance';
export interface StudioStoryMemory {
  day: number;
  title: string;
  text: string;
  tone: 'good' | 'bad' | 'info';
}
export interface StudioStory {
  id: string;
  kind: StudioStoryKind;
  step: number;
  status: StudioStoryStatus;
  workerId: string;
  partnerId: string | null;
  projectId: string | null;
  client: string | null;
  rival: string | null;
  startedDay: number;
  nextAt: number;
  dueAt: number;
  path: string[];
  memories: StudioStoryMemory[];
  baseline: number;
  skill: StudioSkill;
}
export interface StudioStoryLine {
  speaker: string;
  text: string;
}
export interface StudioStoryChoice {
  id: string;
  label: string;
  detail: string;
  disabledReason?: string;
}
export interface StudioStoryVisitor {
  name: string;
  role: string;
  color: string;
}
export interface StudioStoryView {
  id: string;
  kind: StudioStoryKind;
  title: string;
  chapter: string;
  cause: string;
  summary: string;
  status: StudioStoryStatus;
  place: StudioStoryPlace;
  workerIds: string[];
  visitor: StudioStoryVisitor | null;
  lines: StudioStoryLine[];
  choices: StudioStoryChoice[];
  dueAt: number;
  nextAt: number;
  memories: StudioStoryMemory[];
}
export interface StudioMoment {
  id: string;
  storyId: string;
  starts: number;
  ends: number;
  workerIds: string[];
  place: StudioStoryPlace;
}
export interface StudioStories {
  version: 1;
  arcs: StudioStory[];
  moments: StudioMoment[];
  lastStartedDay: number;
  culture: { care: number; craft: number; voice: number };
}
