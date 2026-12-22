import type { ActionResult } from './simulation';
import type { WorldReaction } from './world-reactions';

export type Department = 'studio' | 'operations' | 'terrace';
export type RoomLayout = 'classic' | 'window' | 'social';
export type RoomPalette = 'sage' | 'clay' | 'ink';
export type DeskStyle = 'minimal' | 'creative' | 'focused';
export type OfficePolicy = 'balanced' | 'craft' | 'growth';
export interface OfficeChoice {
  id: string;
  label: string;
  detail: string;
  disabled?: boolean;
  reason?: string;
}
export interface CoworkerView {
  id: string;
  name: string;
  role: string;
  color: string;
  personality: string;
  ambition: string;
  reaction?: WorldReaction;
  mood: string;
  station: string;
  activity: string;
  relationship: number;
  trust: number;
  rivalry: number;
  workload: number;
  memories: string[];
  available: boolean;
}
export interface OfficeMessage {
  id: string;
  sender: string;
  subject: string;
  body: string;
  time: string;
  read: boolean;
  tag: string;
  choices: OfficeChoice[];
  resolved: boolean;
  reply?: string;
}
export interface OfficeChat {
  id: string;
  channel: string;
  speaker: string;
  body: string;
  stamp: string;
}
export interface OfficeCase {
  id: string;
  title: string;
  summary: string;
  department: Department;
  deadline: string;
  status: 'open' | 'resolved' | 'missed';
  choices: OfficeChoice[];
  consequence?: string;
}
export interface OfficeCalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  kind: string;
  detail: string;
}
export interface DelegatedWork {
  taskId: string;
  title: string;
  npcId: string;
  npcName: string;
  due: string;
  status: 'working' | 'complete';
  quality: number;
}
export interface ManagementView {
  unlocked: boolean;
  level: string;
  policy: OfficePolicy;
  morale: number;
  clientConfidence: number;
  budget: number;
  culture: string;
  delegated: DelegatedWork[];
  negotiated: boolean;
  briefing: string;
}
export interface OfficeSnapshot {
  day: number;
  time: string;
  phase: string;
  playerName: string;
  career: string;
  coworkers: CoworkerView[];
  messages: OfficeMessage[];
  chats: OfficeChat[];
  cases: OfficeCase[];
  calendar: OfficeCalendarEvent[];
  management: ManagementView;
  tasks: { id: string; title: string; action: string; done: boolean; delegated: boolean }[];
  journal: { id: string; day: number; title: string; body: string }[];
  room: { layout: RoomLayout; palette: RoomPalette; desk: DeskStyle };
  department: Department;
  focusScheduled: boolean;
}
export type OfficeAction =
  | { type: 'read'; id: string }
  | { type: 'reply'; id: string; choice: string }
  | { type: 'case'; id: string; choice: string }
  | { type: 'chat'; npcId: string; topic: 'help' | 'credit' | 'coffee' | 'boundary' }
  | { type: 'delegate'; taskId: string; npcId: string }
  | { type: 'policy'; policy: OfficePolicy }
  | { type: 'negotiate' }
  | { type: 'focus' }
  | { type: 'department'; department: Department }
  | { type: 'decorate'; layout?: RoomLayout; palette?: RoomPalette; desk?: DeskStyle }
  | { type: 'physical'; activity: 'coffee' | 'carry' | 'rest' };
export interface OfficeBridge {
  getSnapshot(): OfficeSnapshot;
  act(action: OfficeAction): ActionResult;
  sync(): void;
}
