// A data tool's result as the model reads it: what it needs and no more.
// A local model re-reads every result on each step, so each byte costs time.

/** Keys a model never needs: pictures, Jira's rich text, local sync marks. */
const DROPPED = new Set([
  'avatarUrl',
  'iconUrl',
  'adf',
  'self',
  'pending',
  'pendingFields',
]);

/** Epoch ms as the model reads a time: "2026-10-23 14:05", local. */
export function when(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A time field: `at`, `createdAt`, `updatedAt`… holding epoch ms. */
const isTime = (key: string, value: unknown): value is number =>
  typeof value === 'number' &&
  value > 1e12 &&
  (key === 'at' || key.endsWith('At'));

/**
 * The value with empty values (null, '', [], {}) and `DROPPED` keys left
 * out, an issue's numeric `id` beside its `key` too, and times as dates.
 */
export function lean(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(lean).filter((item) => !isEmpty(item));
  }
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    if (DROPPED.has(key)) continue;
    if (key === 'id' && typeof record.key === 'string') continue;
    const next = isTime(key, item) ? when(item) : lean(item);
    if (!isEmpty(next)) out[key] = next;
  }
  return out;
}

const isEmpty = (value: unknown) =>
  value === null ||
  value === undefined ||
  value === '' ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value as object).length === 0);
