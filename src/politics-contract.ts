import type { OfficeChoice, OfficePolicy } from './office-contract';
import type { ActionResult } from './simulation';

export type CandidateId = 'player' | 'maya' | 'theo';
export type EndorserId = 'jules' | 'leon' | 'boss';
export type EncounterStation = 'coffee' | 'lounge' | 'archive' | 'meeting' | 'water';
export interface PoliticsPosition {
  x: number;
  z: number;
}
export interface PoliticsCandidate {
  id: CandidateId;
  name: string;
  platform: OfficePolicy;
  statement: string;
  score: number;
  breakdown: { label: string; points: number }[];
  endorsedBy: string[];
  standing: string;
  applied: boolean;
}
export interface PoliticsEndorsement {
  id: EndorserId;
  name: string;
  preference: string;
  requested: boolean;
  candidate: CandidateId | null;
  status: string;
  action: OfficeChoice;
}
export interface PoliticsClue {
  id: string;
  title: string;
  body: string;
  heardDay: number;
  location: string;
  speakers: string[];
  resolved: boolean;
  chosen?: string;
  consequence?: string;
  choices: OfficeChoice[];
}
export interface PoliticsVerdict {
  id: string;
  day: number;
  winner: CandidateId;
  winnerName: string;
  headline: string;
  body: string;
  scores: {
    id: CandidateId;
    name: string;
    score: number;
    breakdown?: { label: string; points: number }[];
  }[];
  effects?: string[];
  endorsements: { name: string; candidate: CandidateId; changed: boolean }[];
}
/** Contains visible staging, never the conversation transcript or clue title. */
export interface PoliticsEncounter {
  id: string;
  station: EncounterStation;
  department: 'studio';
  x: number;
  z: number;
  npcIds: string[];
  activity: string;
  start: number;
  end: number;
}
export interface PoliticsNearby {
  encounterId: string;
  station: EncounterStation;
  prompt: string;
  speakers: string[];
}
export interface PoliticsSnapshot {
  day: number;
  time: string;
  title: string;
  status: 'upcoming' | 'open' | 'resolved';
  cycle: number;
  startDay: number;
  endDay: number;
  deadline: string;
  daysRemaining: number;
  briefing: string;
  applied: boolean;
  platform: OfficePolicy;
  preparation: number;
  evidence: number;
  actions: OfficeChoice[];
  candidates: PoliticsCandidate[];
  endorsements: PoliticsEndorsement[];
  clues: PoliticsClue[];
  overheardToday: number;
  listeningHint: string;
  activeEncounter: PoliticsEncounter | null;
  currentBoss: { id: CandidateId | 'boss'; name: string; policy: OfficePolicy; detail: string };
  result: PoliticsVerdict | null;
  history: PoliticsVerdict[];
}
export type PoliticsAction =
  | { type: 'apply' }
  | { type: 'platform'; platform: OfficePolicy }
  | { type: 'prepare' }
  | { type: 'endorsement'; npcId: EndorserId }
  | { type: 'listen'; encounterId: string; position: PoliticsPosition }
  | { type: 'clue'; id: string; choice: string };
export interface PoliticsBridge {
  getSnapshot(): PoliticsSnapshot;
  act(action: PoliticsAction): ActionResult;
  sync(): void;
  getEncounter(): PoliticsEncounter | null;
  nearby(position: PoliticsPosition): PoliticsNearby | null;
}
