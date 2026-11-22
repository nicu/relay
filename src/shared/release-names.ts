// Release names, as git tags and Jira versions write them: `v2.3.0`,
// `2.3.0`, `release-2.3.0` and Jira's `Release 2.3.0` are all release
// `2.3.0`. Release readiness orders and matches Jira versions with it.
//
// - `releaseName(name)`: the version a tag or version name stands for, or
//   null when it isn't a release (`nightly`, `v2.3.0-rc.1`).
// - `releaseLine(name)`: what's before the version (`BE - 2.85.0` → `BE`):
//   versions are only before or after others of their line.
// - `compareVersions(a, b)`: semantic versioning's order (`2.9.2` before
//   `2.10.0` before `3.0.0-rc.1` before `3.0.0`); 0 for the same version.
// - `compareReleaseNames(a, b)`: the same, then by text, for sorting.

/**
 * An optional `release` / `rel` / `version` prefix (with `-`, `_`, `/` or a
 * space), an optional `v`, then two to four dot-separated numbers. A
 * pre-release (`-rc.1`) or build suffix is not a release.
 */
const RELEASE = /^(?:(?:release|rel|version)[-_/ ]?)?v?(\d+(?:\.\d+){1,3})$/i;

/** The release a tag or version name stands for (`v2.3.0` → `2.3.0`); null: none. */
export function releaseName(name: string): string | null {
  // Asked again and again for the same few names (every commit's tag, every
  // version, for each release a readiness checks): read each once.
  const known = readNames.get(name);
  if (known !== undefined) return known;
  const read = RELEASE.exec(name.trim())?.[1] ?? null;
  if (readNames.size >= READ_NAMES_MAX) readNames.clear();
  readNames.set(name, read);
  return read;
}

const READ_NAMES_MAX = 10_000;
const readNames = new Map<string, string | null>();

/**
 * A semantic version at a name's end: two to four numbers (a missing one is
 * 0), a pre-release after `-`, build metadata after `+`.
 */
const VERSION =
  /(?<![\d.])v?(\d+(?:\.\d+){1,3})(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z.-]+)?$/i;

interface Version {
  /** Where it starts in its name. */
  at: number;
  core: number[];
  pre: string[];
}

const readVersions = new Map<string, Version | null>();

/** The semantic version a name ends in (`BE - 2.85.0`); null: none. */
export function releaseVersion(name: string): Version | null {
  const known = readVersions.get(name);
  if (known !== undefined) return known;
  const found = VERSION.exec(name.trim());
  const read = found && {
    at: found.index,
    core: found[1].split('.').map(Number),
    pre: found[2]?.split('.') ?? [],
  };
  if (readVersions.size >= READ_NAMES_MAX) readVersions.clear();
  readVersions.set(name, read);
  return read;
}

/**
 * A release's line: its name without its version and the separators before
 * it (`BE - 2.85.0` → `BE`); '' for one that's a version alone, however
 * it's written (`v4.2.0`, `Release 4.2`).
 */
export function releaseLine(name: string): string {
  if (releaseName(name)) return '';
  const trimmed = name.trim();
  const version = releaseVersion(trimmed);
  const line = version
    ? trimmed.slice(0, version.at)
    : trimmed.replace(/v?\d+(?:[.\-_]\d+)*\S*$/i, '');
  return line.replace(/[\s\-–—·:_]+$/, '').trim();
}

/**
 * Semantic versioning's precedence: the numbers, then a pre-release before
 * its release, its parts as numbers or text; build metadata doesn't count.
 * Names without a version (`Sprint 12`) by their text, numbers as numbers.
 */
export function compareVersions(a: string, b: string): number {
  const left = releaseVersion(a);
  const right = releaseVersion(b);
  if (!left || !right) return a.localeCompare(b, undefined, { numeric: true });
  for (let i = 0; i < Math.max(left.core.length, right.core.length); i++) {
    const diff = (left.core[i] ?? 0) - (right.core[i] ?? 0);
    if (diff !== 0) return diff;
  }
  if (!left.pre.length || !right.pre.length)
    return right.pre.length - left.pre.length;
  for (let i = 0; i < Math.min(left.pre.length, right.pre.length); i++) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === y) continue;
    const xNumber = /^\d+$/.test(x);
    const yNumber = /^\d+$/.test(y);
    if (xNumber && yNumber) return Number(x) - Number(y);
    if (xNumber !== yNumber) return xNumber ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return left.pre.length - right.pre.length;
}

/** Orders release names by version (`compareVersions`), then as text. */
export function compareReleaseNames(a: string, b: string): number {
  return compareVersions(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}
