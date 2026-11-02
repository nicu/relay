// Updates (docs/updates.md): builds are published as releases of a public
// repository that holds no source, only releases and issues. Main checks its
// latest release; the `app.update` store says what it found.

/** The public releases repository (`owner/name`). */
export const RELEASES_REPO = 'nicu/relay-releases';
export const RELEASES_URL = `https://github.com/${RELEASES_REPO}/releases`;
/** New issue, with the repository's templates to pick from. */
export const NEW_ISSUE_URL = `https://github.com/${RELEASES_REPO}/issues/new/choose`;

/**
 * The release keys' public halves (Ed25519, SPKI DER in base64), from
 * `npm run release:keygen`. Before installing, the app checks that a
 * release's signed file list is signed by one of these, and every file it
 * downloads matches the list (docs/updates.md › Signing). More than one
 * while rotating: the new key ships a release before it signs one.
 *
 * With none, updates install unchecked and say "unsigned build"; with a key
 * here, an unsigned or wrongly signed release never installs.
 */
export const RELEASE_PUBLIC_KEYS: readonly string[] = [
  // release-1: signs releases.
  'MCowBQYDK2VwAyEAaNtVqcQzIu72nFjMbrLhnd5PeeWFVj/R6OUBim/Iqt4=',
  // release-2: the backup, kept apart; signs only if release-1 is lost or leaked.
  'MCowBQYDK2VwAyEAi4Ouy189bBpnfI1xQ9alupVqKZXCGpA9JOHguCX+/Ho=',
];

/** The release page of a version. */
export const releaseUrl = (version: string) =>
  `${RELEASES_URL}/tag/v${version}`;

/**
 * How this build takes an update:
 * - `download`: the release's zip goes to Downloads; the user swaps the app
 *   (macOS: builds are signed ad-hoc, which Squirrel.Mac refuses).
 * - `install`: Squirrel downloads it and installs on restart (Windows).
 * - `page`: the release page opens in the browser (Linux, or a release
 *   with no build for this platform).
 */
export type UpdateMethod = 'download' | 'install' | 'page';

/** Store `app.update`. */
export interface UpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'current'
    | 'available'
    | 'downloading'
    | 'ready'
    | 'error';
  /** The version running. */
  version: string;
  /** The newest release, once a check found one newer than `version`. */
  latest: { version: string; url: string; publishedAt: string } | null;
  method: UpdateMethod;
  /** Downloading: how much has arrived, 0 to 1 (null: size unknown). */
  progress: number | null;
  /** Ready to swap: the downloaded file (method `download`). */
  file: string | null;
  checkedAt: number | null;
  error: string | null;
  /** This build holds no release key, so updates install without a signature check. */
  unsigned: boolean;
}

/** `1.10.0` > `1.9.2`; a `v` prefix and anything after `-` or `+` are ignored. */
export function isNewerVersion(candidate: string, current: string) {
  const parts = (value: string) =>
    value
      .replace(/^v/i, '')
      .split(/[-+]/)[0]
      .split('.')
      .map((part) => Number.parseInt(part, 10) || 0);
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff) return diff > 0;
  }
  return false;
}
