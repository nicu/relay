// Where a coding CLI is on this computer. An app started from the Dock or
// the Start menu gets a short PATH, without the folders a shell adds, so
// the usual install folders are looked in as well.

import { accessSync, constants, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { CliTool } from '../../../shared/assistant-cli';

/** Folders installers put a CLI in, after the PATH's own. */
const usualFolders = (home: string) => [
  join(home, '.local', 'bin'),
  join(home, '.claude', 'local'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(home, '.npm-global', 'bin'),
  join(home, '.bun', 'bin'),
  join(home, '.volta', 'bin'),
  join(home, '.codex', 'bin'),
];

/** A file that can be run. */
function runnable(path: string) {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The CLI's full path, or null when it isn't installed. Only a program
 * itself: a `.cmd` shim (npm on Windows) needs a shell, which nothing here
 * goes through.
 */
export function findCli(
  tool: CliTool,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): string | null {
  const names = platform === 'win32' ? [`${tool}.exe`] : [tool];
  const folders = [
    ...(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean),
    ...usualFolders(home),
  ];
  for (const folder of folders) {
    for (const name of names) {
      const path = join(folder, name);
      if (runnable(path)) return path;
    }
  }
  return null;
}
