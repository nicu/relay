// Release names, as git tags and Jira versions write them: `v2.3.0`,
// `2.3.0`, `release-2.3.0` and Jira's `Release 2.3.0` are all release
// `2.3.0` (docs/plans/product-knowledge.md §2). Git ingest names a commit's
// first release tag with it; answering maps Jira versions to tags with it.
//
// - `releaseName(name)`: the version a tag or version name stands for, or
//   null when it isn't a release (`nightly`, `v2.3.0-rc.1`).
// - `compareReleaseNames(a, b)`: orders two normalised names by their
//   numbers (`2.10.0` after `2.9.1`).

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

/** Orders two release names by their numbers, missing parts as 0; then as text. */
export function compareReleaseNames(a: string, b: string): number {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0 && !Number.isNaN(diff)) return diff;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
