export type SaveMode = 'office' | 'studio';
export interface SaveCopy {
  raw: string;
  at: number;
}
export interface SaveStatus {
  ok: boolean;
  at: number | null;
  backupOK: boolean;
  error?: string;
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const MAX = 1_000_000;
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
export function validGame(value: unknown, mode: SaveMode): value is Record<string, unknown> {
  if (
    !object(value) ||
    value.version !== 1 ||
    typeof value.day !== 'number' ||
    !Number.isInteger(value.day) ||
    value.day < 1 ||
    value.day > 10000 ||
    typeof value.name !== 'string'
  )
    return false;
  if (mode === 'office')
    return (
      ['office', 'home', 'summary', 'ending'].includes(String(value.phase)) &&
      Array.isArray(value.tasks) &&
      typeof value.money === 'number' &&
      Number.isFinite(value.money)
    );
  return (
    ['playing', 'review', 'won', 'closed'].includes(String(value.phase)) &&
    Array.isArray(value.workers) &&
    Array.isArray(value.furniture) &&
    Array.isArray(value.projects) &&
    typeof value.cash === 'number' &&
    Number.isFinite(value.cash)
  );
}
export function parseGame(raw: string, mode: SaveMode): Record<string, unknown> {
  if (!raw || raw.length > MAX || new TextEncoder().encode(raw).byteLength > MAX)
    throw new Error('This save is empty or larger than 1 MB.');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('This is not valid save JSON. Your current story has not changed.');
  }
  if (object(value) && value.format === 'office-hours-save') {
    if (value.version !== 1) throw new Error('This export version is not supported.');
    if (value.mode !== mode)
      throw new Error(
        `This file belongs to ${value.mode === 'studio' ? 'Independent studio' : 'office life'}. Open that mode to import it.`,
      );
    value = value.state;
  }
  if (!validGame(value, mode))
    throw new Error(
      'This is not a supported save for this mode. Your current story has not changed.',
    );
  return value;
}
export function exportGame(raw: string, mode: SaveMode, at = Date.now()): string {
  return JSON.stringify(
    {
      format: 'office-hours-save',
      version: 1,
      mode,
      savedAt: new Date(at).toISOString(),
      state: parseGame(raw, mode),
    },
    null,
    2,
  );
}
function signature(raw: string) {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}
export class SaveVault {
  private status: SaveStatus = { ok: false, at: null, backupOK: true };
  readonly mode: SaveMode;
  private store: () => Store;
  private clock: () => number;
  constructor(mode: SaveMode, store: () => Store = () => localStorage, clock = () => Date.now()) {
    this.mode = mode;
    this.store = store;
    this.clock = clock;
  }
  get key() {
    return this.mode === 'office' ? 'office-hours-save-v1' : 'office-hours-independent-v1';
  }
  private valid(raw: string | null): raw is string {
    if (!raw) return false;
    try {
      parseGame(raw, this.mode);
      return true;
    } catch {
      return false;
    }
  }
  read(): string | null {
    try {
      const raw = this.store().getItem(this.key);
      return this.valid(raw) ? raw : null;
    } catch {
      return null;
    }
  }
  hasPrimary(): boolean {
    try {
      return this.store().getItem(this.key) !== null;
    } catch {
      return false;
    }
  }
  backups(): SaveCopy[] {
    try {
      const value: unknown = JSON.parse(this.store().getItem(this.key + '-backups') || '[]');
      return Array.isArray(value)
        ? value
            .filter(
              (v): v is SaveCopy =>
                object(v) &&
                typeof v.raw === 'string' &&
                this.valid(v.raw) &&
                typeof v.at === 'number' &&
                Number.isFinite(v.at) &&
                v.at > 0,
            )
            .slice(0, 3)
        : [];
    } catch {
      return [];
    }
  }
  info(): SaveStatus {
    if (this.status.at !== null || this.status.error) return { ...this.status };
    try {
      const raw = this.read(),
        meta = JSON.parse(this.store().getItem(this.key + '-meta') || 'null');
      return {
        ok: !!raw,
        at:
          raw &&
          meta?.signature === signature(raw) &&
          typeof meta.at === 'number' &&
          Number.isFinite(meta.at)
            ? meta.at
            : null,
        backupOK: true,
      };
    } catch {
      return { ...this.status };
    }
  }
  write(raw: string, options: { protect?: boolean; checkpoint?: boolean } = {}): SaveStatus {
    const at = this.clock(),
      lastAt = this.info().at;
    let backupOK = true;
    try {
      raw = JSON.stringify(parseGame(raw, this.mode));
      const store = this.store(),
        previous = this.read(),
        copies = this.backups();
      if (
        previous &&
        previous !== raw &&
        (options.protect || options.checkpoint || !copies.length || at - copies[0].at >= 60_000)
      ) {
        const priorAt = this.info().at ?? at;
        const next = [
          { raw: previous, at: priorAt },
          ...copies.filter((c) => c.raw !== previous),
        ].slice(0, 3);
        try {
          store.setItem(this.key + '-backups', JSON.stringify(next));
        } catch {
          backupOK = false;
          if (options.protect)
            throw new Error(
              'Could not protect the current story. Export it before replacing it, or free browser storage.',
            );
        }
      }
      store.setItem(this.key, raw);
      try {
        store.setItem(this.key + '-meta', JSON.stringify({ at, signature: signature(raw) }));
      } catch {
        /* The primary write succeeded, but next session may have no timestamp. */
      }
      this.status = { ok: true, at, backupOK };
      return this.status;
    } catch (error) {
      this.status = {
        ok: false,
        at: lastAt,
        backupOK,
        error:
          error instanceof Error
            ? error.message
            : 'Browser saving is unavailable. Export your story before closing this tab.',
      };
      return this.status;
    }
  }
  clear() {
    try {
      this.store().removeItem(this.key);
      this.store().removeItem(this.key + '-meta');
      this.status = { ok: false, at: null, backupOK: true };
    } catch {
      this.status.ok = false;
    }
  }
}
export const officeVault = new SaveVault('office');
export const studioVault = new SaveVault('studio');
export function lastSaved(status: SaveStatus): string {
  if (!status.ok)
    return status.at
      ? `Save failed · last saved ${new Date(status.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
      : 'Not saved on this device · export to keep your story';
  return status.at
    ? `Last saved ${new Date(status.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}${status.backupOK ? '' : ' · backup unavailable'}`
    : 'Existing save · time unknown';
}
