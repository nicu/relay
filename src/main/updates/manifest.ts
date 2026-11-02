// The signed list of a release's files (docs/updates.md › Signing): written
// and signed at publish (sign.ts), checked by the app before anything
// installs (verify.ts). Electron-free.

/** One uploaded file, as the release lists it. */
export interface ManifestFile {
  /** The asset's name on the release (GitHub's spelling of the file name). */
  name: string;
  size: number;
  /** SHA-256 of the file, lower-case hex. */
  sha256: string;
}

/**
 * `release-<platform>-<arch>.json`: what one platform's `npm run publish`
 * uploaded. Each platform adds its own to the same draft, so the names differ.
 */
export interface ReleaseManifest {
  version: string;
  platform: string;
  arch: string;
  files: ManifestFile[];
}

/** The manifest's asset name for a platform and CPU. */
export const manifestName = (platform: string, arch: string) =>
  `release-${platform}-${arch}.json`;

/** The signature beside it: Ed25519 over the manifest's exact bytes, base64. */
export const signatureName = (manifest: string) => `${manifest}.sig`;

/**
 * The name GitHub gives an uploaded file, as Forge's GitHub publisher
 * predicts it (`GitHub.sanitizeName`): `Relay-1.0.0 Setup.exe` is
 * `Relay-1.0.0.Setup.exe`.
 */
export function assetName(file: string) {
  const base = file.split(/[\\/]/).pop() ?? '';
  return base
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^\w_.@+-]+/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\./, '')
    .replace(/\.$/, '');
}

/** A name that is a file name only: no folder, nothing that climbs out. */
export const isPlainName = (name: string) =>
  /^[\w.@+-]+$/.test(name) && name !== '.' && name !== '..';

/** The bytes that are signed and uploaded. */
export const serializeManifest = (manifest: ReleaseManifest) =>
  `${JSON.stringify(manifest, null, 2)}\n`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseFile(value: unknown): ManifestFile | null {
  if (!isRecord(value)) return null;
  const { name, size, sha256 } = value;
  if (typeof name !== 'string' || !isPlainName(name)) return null;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0)
    return null;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  return { name, size, sha256 };
}

/** The manifest in `text`, or null when it isn't one (any field wrong). */
export function parseManifest(text: string): ReleaseManifest | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const { version, platform, arch, files } = value;
  if (
    typeof version !== 'string' ||
    typeof platform !== 'string' ||
    typeof arch !== 'string' ||
    !Array.isArray(files)
  )
    return null;
  const parsed: ManifestFile[] = [];
  for (const entry of files) {
    const file = parseFile(entry);
    if (!file) return null;
    parsed.push(file);
  }
  // A name twice would let the second entry say something else.
  if (new Set(parsed.map((file) => file.name)).size !== parsed.length)
    return null;
  return { version, platform, arch, files: parsed };
}
