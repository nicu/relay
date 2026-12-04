// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installedCode, installedPlugins, readPluginFolder } from '../install';

// Installed plugins (docs/plugins.md › Installed plugins): each folder in
// the plugins folder holds a manifest and one code file, by any name.

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true });
});
const temp = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'relay-plugins-'));
  made.push(dir);
  return dir;
};

const manifest = (id: string) => ({
  id,
  name: 'Status walk',
  version: '1.0.0',
  description: 'Walks an issue through its statuses.',
  access: 'read-write',
  commands: [{ name: 'walk', title: 'Move to In Construction' }],
});

/** A plugin's folder: its manifest (as JSON, or text as it is) and code. */
function folder(
  under: string,
  name: string,
  files: { manifest?: unknown; code?: string },
) {
  const dir = path.join(under, name);
  mkdirSync(dir, { recursive: true });
  if (files.manifest !== undefined)
    writeFileSync(
      path.join(dir, 'plugin.json'),
      typeof files.manifest === 'string'
        ? files.manifest
        : JSON.stringify(files.manifest),
    );
  if (files.code !== undefined)
    writeFileSync(path.join(dir, 'index.js'), files.code);
  return dir;
}

const CODE = 'module.exports = { commands: { walk: () => null } };';
const none = new Set<string>();

describe('readPluginFolder', () => {
  it('reads the manifest of a folder holding it and its code', () => {
    const dir = folder(temp(), 'my copy', {
      manifest: manifest('status-walk'),
      code: CODE,
    });
    expect(readPluginFolder(dir, none).id).toBe('status-walk');
  });

  it('says what’s missing or wrong', () => {
    const under = temp();
    expect(() => readPluginFolder(folder(under, 'empty', {}), none)).toThrow(
      /has no plugin\.json/,
    );
    expect(() =>
      readPluginFolder(
        folder(under, 'no-code', { manifest: manifest('status-walk') }),
        none,
      ),
    ).toThrow(/has no index\.js/);
    expect(() =>
      readPluginFolder(
        folder(under, 'broken', { manifest: '{ nope', code: CODE }),
        none,
      ),
    ).toThrow(/isn’t JSON/);
  });

  it('refuses a plugin that takes a built-in one’s id', () => {
    const dir = folder(temp(), 'copy', {
      manifest: manifest('worklogs-csv'),
      code: CODE,
    });
    expect(() => readPluginFolder(dir, new Set(['worklogs-csv']))).toThrow(
      /one of Relay’s own plugins/,
    );
  });
});

describe('installedPlugins', () => {
  it('finds each plugin by any folder name, leaving out and naming the rest', () => {
    const dir = temp();
    const walk = folder(dir, 'Status walk (team)', {
      manifest: manifest('status-walk'),
      code: CODE,
    });
    folder(dir, 'emptied', {});
    folder(dir, 'two', { manifest: manifest('status-walk'), code: CODE });
    const { plugins, problems } = installedPlugins(dir, none);
    expect(plugins).toEqual([
      { manifest: expect.objectContaining({ id: 'status-walk' }), dir: walk },
    ]);
    expect(problems).toEqual([
      expect.stringMatching(/^emptied: it has no plugin\.json/),
      'two: “status-walk” is in Status walk (team) already',
    ]);
    expect(installedCode(walk)).toBe(CODE);
  });

  it('passes over a built-in plugin’s folder of files (its template)', () => {
    const dir = temp();
    folder(dir, 'invoice', {});
    writeFileSync(path.join(dir, 'invoice', 'template.html'), '<p>x</p>');
    expect(installedPlugins(dir, new Set(['invoice']))).toEqual({
      plugins: [],
      problems: [],
    });
  });

  it('has none while the folder is missing', () => {
    expect(installedPlugins(path.join(temp(), 'plugins'), none)).toEqual({
      plugins: [],
      problems: [],
    });
  });
});
