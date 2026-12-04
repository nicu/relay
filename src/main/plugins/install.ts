// Installed plugins (docs/plugins.md › Installed plugins): the user copies a
// plugin's folder, its manifest and its one code file, into Relay's plugins
// folder (Settings › Plugins › Open folder); Relay reads each from there.
// Electron-free: reading and checking only.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { errorMessage } from '../../shared/errors';
import {
  parseManifest,
  type PluginManifest,
} from '../../shared/plugins/manifest';

/** What a plugin's folder holds. */
export const MANIFEST_FILE = 'plugin.json';
export const CODE_FILE = 'index.js';

/** A plugin found in the plugins folder, and its own folder there. */
export interface InstalledPlugin {
  manifest: PluginManifest;
  dir: string;
}

/** A folder's plugin manifest; throws saying what's wrong with it. */
export function readPluginFolder(
  folder: string,
  builtInIds: ReadonlySet<string>,
): PluginManifest {
  const has = (name: string) => {
    try {
      return readFileSync(path.join(folder, name), 'utf8');
    } catch {
      throw new Error(
        `it has no ${name}: a plugin’s folder holds its ${MANIFEST_FILE} and ${CODE_FILE}`,
      );
    }
  };
  const manifestText = has(MANIFEST_FILE);
  let raw: unknown;
  try {
    raw = JSON.parse(manifestText);
  } catch (error) {
    throw new Error(`its ${MANIFEST_FILE} isn’t JSON: ${errorMessage(error)}`);
  }
  const manifest = parseManifest(raw);
  if (builtInIds.has(manifest.id))
    throw new Error(
      `“${manifest.id}” is one of Relay’s own plugins: give it another id`,
    );
  has(CODE_FILE);
  return manifest;
}

/**
 * The plugins in `dir`, one folder each, by any name. A folder that doesn't
 * read as a plugin, or holds an id another folder already has, is left out
 * and said in `problems`; one named for a built-in plugin, with no manifest,
 * holds that plugin's files, and is passed over.
 */
export function installedPlugins(
  dir: string,
  builtInIds: ReadonlySet<string>,
): { plugins: InstalledPlugin[]; problems: string[] } {
  let names: string[];
  try {
    names = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return { plugins: [], problems: [] };
  }
  const plugins: InstalledPlugin[] = [];
  const problems: string[] = [];
  for (const name of names) {
    const folder = path.join(dir, name);
    // Relay's own plugin's folder, its files (a template): not one to load.
    if (builtInIds.has(name) && !existsSync(path.join(folder, MANIFEST_FILE)))
      continue;
    try {
      const manifest = readPluginFolder(folder, builtInIds);
      const other = plugins.find((one) => one.manifest.id === manifest.id);
      if (other)
        throw new Error(
          `“${manifest.id}” is in ${path.basename(other.dir)} already`,
        );
      plugins.push({ manifest, dir: folder });
    } catch (error) {
      problems.push(`${name}: ${errorMessage(error)}`);
    }
  }
  return { plugins, problems };
}

/** A plugin's code, as its folder holds it now. */
export const installedCode = (folder: string) =>
  readFileSync(path.join(folder, CODE_FILE), 'utf8');
