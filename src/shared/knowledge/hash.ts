// Stable ids and hashes for knowledge: pure, synchronous and the same in
// every process, so main, a worker and a test name a thing alike.

/** cyrb53: a fast 53-bit string hash, seeded. */
function cyrb53(text: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** 106 bits as 28 hex characters: plenty for ids within one database. */
export function stableHash(text: string): string {
  return (
    cyrb53(text, 0).toString(16).padStart(14, '0') +
    cyrb53(text, 0x9e3779b9).toString(16).padStart(14, '0')
  );
}

/**
 * JSON with object keys sorted at every depth, so equal values give equal
 * text whatever order their keys were built in. `undefined` fields are
 * left out, as `JSON.stringify` does.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((one) => canonicalJson(one ?? null)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const fields = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
  return `{${fields.join(',')}}`;
}

/** An id from its parts: `prefix:` and the hash of the parts. */
export const idOf = (prefix: string, ...parts: unknown[]) =>
  `${prefix}:${stableHash(canonicalJson(parts))}`;

/** Comparison by plain code units: the same order on every machine and locale. */
export const byCodeUnits = (a: string, b: string) =>
  a < b ? -1 : a > b ? 1 : 0;
