/** Shared pure sanitization and clamping helpers for untrusted save data and bounded numeric state. */

export function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

export function clampFinite(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function asRecordOrNull(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

export function finiteNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

export function flooredInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.floor(finiteNumber(value, fallback, min, max));
}

export function sanitizeText(value: unknown, fallback = '', max = 200): string {
  return typeof value === 'string' ? value.replace(/[<>\u0000-\u001f]/g, '').slice(0, max) : fallback;
}

export function sanitizeTrimmedText(value: unknown, fallback: string, max = 200): string {
  return typeof value === 'string' ? value.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max) || fallback : fallback;
}

export function sliceText(value: unknown, fallback = '', max = 400): string {
  return typeof value === 'string' ? value.slice(0, max) : fallback;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function tailSlice(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? (max <= 0 ? [] : value.slice(-max)) : [];
}

export function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}
