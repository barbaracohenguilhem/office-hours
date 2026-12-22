import type { StudioFurniture, StudioFurnitureKind, StudioSnapshot } from './studio-contract.ts';
import { STUDIO_CATALOG, validateStudioLayout } from './studio-engine.ts';

const CATALOG = Object.fromEntries(STUDIO_CATALOG.map(item => [item.kind, item])) as Record<StudioFurnitureKind, (typeof STUDIO_CATALOG)[number]>;

const cloneFurniture = (items: StudioFurniture[]): StudioFurniture[] => items.map(item => ({ ...item }));

export interface StudioDraftSummary {
  added: StudioFurniture[];
  moved: StudioFurniture[];
  soldBaseline: StudioFurniture[];
  addedCost: number;
  soldCredit: number;
  soldLoss: number;
  netCost: number;
  projectedCash: number;
  isDirty: boolean;
  validation: { ok: boolean; reason: string };
}

/**
 * Pure staging buffer for draft-and-commit build mode.
 * Never mutates engine.state directly; computes projected costs and undo/redo history locally.
 */
export class StudioDraftSession {
  readonly baseline: StudioFurniture[];
  private readonly baselineById: Map<string, StudioFurniture>;
  furniture: StudioFurniture[];
  private undoStack: StudioFurniture[][] = [];
  private redoStack: StudioFurniture[][] = [];
  private draftSerial = 1;

  constructor(initialFurniture: StudioFurniture[]) {
    this.baseline = cloneFurniture(initialFurniture);
    this.baselineById = new Map(this.baseline.map(item => [item.id, item]));
    this.furniture = cloneFurniture(initialFurniture);
  }

  private pushUndo() {
    this.undoStack.push(cloneFurniture(this.furniture));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  isBaseline(id: string): boolean {
    return this.baselineById.has(id);
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  isDirty(): boolean {
    if (this.furniture.length !== this.baseline.length) return true;
    const currentById = new Map(this.furniture.map(item => [item.id, item]));
    for (const base of this.baseline) {
      const cur = currentById.get(base.id);
      if (!cur || cur.kind !== base.kind || cur.col !== base.col || cur.row !== base.row || cur.rotation !== base.rotation) {
        return true;
      }
    }
    return false;
  }

  canPlace(kind: StudioFurnitureKind, col: number, row: number, rotation: 0 | 1, expansion: 0 | 1 | 2, ignoreId?: string): { ok: boolean; reason: string } {
    if (!Object.hasOwn(CATALOG, kind) || !Number.isInteger(col) || !Number.isInteger(row) || (rotation !== 0 && rotation !== 1)) {
      return { ok: false, reason: 'Choose a valid grid square.' };
    }
    if (ignoreId && !this.furniture.some(item => item.id === ignoreId)) {
      return { ok: false, reason: 'That furniture is no longer here.' };
    }
    if (!ignoreId && this.furniture.length >= 60) {
      return { ok: false, reason: 'The floor is full (60 items max).' };
    }
    const candidate = this.furniture
      .filter(item => item.id !== ignoreId)
      .concat({ id: ignoreId ?? 'draft-preview', kind, col, row, rotation });
    return validateStudioLayout(candidate, expansion);
  }

  place(kind: StudioFurnitureKind, col: number, row: number, rotation: 0 | 1, expansion: 0 | 1 | 2): { ok: boolean; id?: string; reason: string } {
    const check = this.canPlace(kind, col, row, rotation, expansion);
    if (!check.ok) return { ok: false, reason: check.reason };
    this.pushUndo();
    let id = `draft-${this.draftSerial++}`;
    while (this.baselineById.has(id) || this.furniture.some(item => item.id === id)) {
      id = `draft-${this.draftSerial++}`;
    }
    this.furniture = this.furniture.concat({ id, kind, col, row, rotation });
    return { ok: true, id, reason: check.reason };
  }

  move(id: string, col: number, row: number, rotation: 0 | 1, expansion: 0 | 1 | 2): { ok: boolean; reason: string } {
    const current = this.furniture.find(item => item.id === id);
    if (!current) return { ok: false, reason: 'That furniture is no longer here.' };
    const check = this.canPlace(current.kind, col, row, rotation, expansion, id);
    if (!check.ok) return { ok: false, reason: check.reason };
    if (current.col === col && current.row === row && current.rotation === rotation) {
      return { ok: true, reason: 'Position unchanged.' };
    }
    this.pushUndo();
    this.furniture = this.furniture.map(item => (item.id === id ? { ...item, col, row, rotation } : item));
    return { ok: true, reason: check.reason };
  }

  remove(id: string): { ok: boolean; wasDraft: boolean; item?: StudioFurniture; refund: number; loss: number } {
    const current = this.furniture.find(item => item.id === id);
    if (!current) return { ok: false, wasDraft: false, refund: 0, loss: 0 };
    this.pushUndo();
    this.furniture = this.furniture.filter(item => item.id !== id);
    const price = CATALOG[current.kind].price;
    const wasDraft = !this.baselineById.has(id);
    const refund = wasDraft ? price : Math.round(price * 0.6);
    const loss = wasDraft ? 0 : price - refund;
    return { ok: true, wasDraft, item: current, refund, loss };
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(cloneFurniture(this.furniture));
    this.furniture = prev;
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(cloneFurniture(this.furniture));
    this.furniture = next;
    return true;
  }

  getSummary(snapshot: StudioSnapshot): StudioDraftSummary {
    const s = snapshot.state;
    const currentIds = new Set(this.furniture.map(item => item.id));
    const added = this.furniture.filter(item => !this.baselineById.has(item.id));
    const soldBaseline = this.baseline.filter(item => !currentIds.has(item.id));
    const moved = this.furniture.filter(item => {
      const prev = this.baselineById.get(item.id);
      return !!prev && (prev.col !== item.col || prev.row !== item.row || prev.rotation !== item.rotation);
    });
    const addedCost = added.reduce((sum, item) => sum + CATALOG[item.kind].price, 0);
    const soldOriginal = soldBaseline.reduce((sum, item) => sum + CATALOG[item.kind].price, 0);
    const soldCredit = soldBaseline.reduce((sum, item) => sum + Math.round(CATALOG[item.kind].price * 0.6), 0);
    const soldLoss = soldOriginal - soldCredit;
    const netCost = addedCost - soldCredit;
    const projectedCash = s.cash - netCost;
    const nowMinutes = (s.day - 1) * 480 + s.minute;

    let validation = validateStudioLayout(this.furniture, s.expansion);
    if (validation.ok && this.furniture.length > 60) {
      validation = { ok: false, reason: 'Keep the studio at 60 items or fewer.' };
    }
    if (validation.ok && this.furniture.filter(item => item.kind === 'desk').length < s.workers.length) {
      validation = { ok: false, reason: `Keep at least ${s.workers.length} workstation${s.workers.length === 1 ? '' : 's'} for your team.` };
    }
    if (validation.ok) {
      const meetingCount = this.furniture.filter(item => item.kind === 'meeting').length;
      if (meetingCount === 0 && s.life.sessions.some(session => session.kind === 'mediation' || session.kind === 'project-review')) {
        validation = { ok: false, reason: 'Finish the scheduled conversation or client review before removing the last meeting table.' };
      } else if (meetingCount === 0 && s.stories?.moments.some(moment => moment.place === 'meeting' && moment.ends > nowMinutes)) {
        validation = { ok: false, reason: 'Let the client conversation finish before removing the last meeting table.' };
      }
    }
    if (validation.ok && s.cash < netCost) {
      validation = { ok: false, reason: `Not enough cash: needs $${Math.round(netCost).toLocaleString('en-US')} net.` };
    }

    return {
      added,
      moved,
      soldBaseline,
      addedCost,
      soldCredit,
      soldLoss,
      netCost,
      projectedCash,
      isDirty: this.isDirty(),
      validation,
    };
  }
}
