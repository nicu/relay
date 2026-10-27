import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { ThirdPartyLicense } from '../src/shared/licenses.ts';

const ID = 'virtual:licenses';
const RESOLVED = `\0${ID}`;

// The files a license asks to be kept with copies of the package.
const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\b|[._-])/i;

// Electron is a dev dependency of the build but ships as the app's runtime.
const RUNTIME = ['node_modules/electron'];

interface LockPackage {
  name?: string;
  version?: string;
  license?: string;
  dev?: boolean;
  devOptional?: boolean;
}

function licenseText(dir: string) {
  return readdirSync(dir)
    .filter((file) => LICENSE_FILE.test(file))
    .sort()
    .map((file) => readFileSync(path.join(dir, file), 'utf8').trim())
    .join('\n\n');
}

/** Every package that ships in the app, from the lockfile, one per name@version. */
function collect(root: string): ThirdPartyLicense[] {
  const lock = JSON.parse(
    readFileSync(path.join(root, 'package-lock.json'), 'utf8'),
  ) as { packages: Record<string, LockPackage> };
  const found = new Map<string, ThirdPartyLicense>();
  for (const [where, pkg] of Object.entries(lock.packages)) {
    if (!where) continue;
    if ((pkg.dev || pkg.devOptional) && !RUNTIME.includes(where)) continue;
    // A binary for another platform isn't installed, so it doesn't ship.
    const dir = path.join(root, where);
    if (!existsSync(dir)) continue;
    const name =
      pkg.name ?? where.slice(where.lastIndexOf('node_modules/') + 13);
    const version = pkg.version ?? '';
    const key = `${name}@${version}`;
    if (found.has(key)) continue;
    found.set(key, {
      name,
      version,
      license: pkg.license ?? 'Unknown',
      text: licenseText(dir),
    });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * `virtual:licenses`: the open-source packages Relay ships with and their
 * license texts, for Settings › Licenses. Read again on every build, so the
 * list follows the lockfile.
 */
export function licenses(): Plugin {
  const root = path.resolve(import.meta.dirname, '..');
  return {
    name: 'licenses',
    resolveId: (id) => (id === ID ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return undefined;
      this.addWatchFile(path.join(root, 'package-lock.json'));
      return `export const licenses = ${JSON.stringify(collect(root))};`;
    },
  };
}
