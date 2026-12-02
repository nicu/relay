// @vitest-environment node
// The status walk plugin (examples/status-walk/, docs/plans/status-walk-plugin.md)
// as Relay runs it: built to one file as the app builds it, in the plugin sandbox,
// `relay` answered here as main would, over ONE's two workflows to
// Construction: the Generic one with its design steps, the Bug one without.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { parseManifest } from '../../../shared/plugins/manifest';
import { createPluginSandbox, type SandboxHost } from '../sandbox';

vi.mock('electron', () => {
  throw new Error('The example needs no Electron.');
});

const FOLDER = path.join(__dirname, '../../../../examples/status-walk');
let CODE = '';

// One CommonJS file, as forge.config.mts builds `.vite/build/plugins/status-walk.cjs`.
beforeAll(async () => {
  const built = await build({
    configFile: path.join(__dirname, '../../../../vite.process.config.mts'),
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: path.join(FOLDER, 'index.ts'),
        formats: ['cjs'],
        fileName: 'status-walk',
      },
    },
  });
  const [output] = Array.isArray(built) ? built : [built];
  CODE = (output as { output: { code: string }[] }).output[0].code;
});

/** Where Jira lets an issue move from each status (forward and back). */
type Workflow = Record<string, string[]>;
const GENERIC: Workflow = {
  Open: ['Backlog', 'Business Requirements', 'Approved for Development'],
  Backlog: ['Business Requirements', 'Open'],
  'Business Requirements': ['Approved for Development', 'Backlog', 'Open'],
  'Approved for Development': [
    'Engineering Requirements',
    'Business Requirements',
    'Backlog',
    'Ready to test - DEV',
  ],
  'Engineering Requirements': ['Detailed Design', 'Approved for Development'],
  'Detailed Design': ['Design Review'],
  'Design Review': ['Construction', 'Detailed Design'],
  Construction: ['Code Review', 'Engineering Requirements', 'Backlog'],
  'Code Review': ['Ready to test - DEV', 'Construction'],
};
const BUG: Workflow = {
  Open: ['Backlog', 'Approved for Development'],
  Backlog: ['Approved for Development', 'Open'],
  'Approved for Development': [
    'Construction',
    'Backlog',
    'Open',
    'Ready to test - DEV',
  ],
  Construction: ['Code Review', 'Approved for Development'],
};
const NAMES = [
  ...new Set([...Object.keys(GENERIC), ...Object.values(GENERIC).flat()]),
];
const status = (name: string) => ({ id: String(NAMES.indexOf(name)), name });

/** Main's side: the issue moving through `workflow` as `issues.moveNow` answers. */
function jira(
  workflow: Workflow,
  start: string,
  moveNow?: (to: string) => unknown,
) {
  let at = start;
  const moved: string[] = [];
  const toasts: string[] = [];
  const answer = (method: string, args: unknown[]): unknown => {
    const [name, params] = args as [string, { statusId?: string }];
    if (method === 'toast') return void toasts.push(String(args[0]));
    if (method === 'query') return { issue: { status: { name: at } } };
    if (name === 'issues.transitions')
      return { state: 'ready', moves: (workflow[at] ?? []).map(status) };
    if (name === 'issues.moveNow') {
      const to = NAMES[Number(params.statusId)];
      const custom = moveNow?.(to);
      if (custom) return custom;
      at = to;
      moved.push(to);
      return { state: 'moved', status: status(to) };
    }
    return null;
  };
  const host: SandboxHost = {
    call(method, args, done) {
      const value = answer(method, JSON.parse(args) as unknown[]);
      setTimeout(() => done(true, JSON.stringify(value ?? null)), 0);
    },
    log: () => undefined,
  };
  return { host, moved, toasts, at: () => at };
}

const walk = (host: SandboxHost) =>
  createPluginSandbox('status-walk', CODE, host).run('walk', {
    params: null,
    context: { key: 'CRUISE-2392', statusId: '0', status: 'Open' },
    origin: 'window',
  });

describe('the status walk example', () => {
  it('its manifest reads, its button on every step before Construction', () => {
    const manifest = parseManifest(
      JSON.parse(readFileSync(path.join(FOLDER, 'plugin.json'), 'utf8')),
    );
    expect(manifest.contributions[0]).toMatchObject({
      slot: 'issue.status',
      statuses: [
        'Open',
        'Backlog',
        'Business Requirements',
        'Approved for Development',
        'Engineering Requirements',
        'Detailed Design',
        'Design Review',
      ],
    });
  });

  it('walks the Generic workflow’s design steps, taking the furthest step Jira offers', async () => {
    const fake = jira(GENERIC, 'Open');
    await expect(walk(fake.host)).resolves.toEqual({
      key: 'CRUISE-2392',
      status: 'Construction',
    });
    // From Open, Approve for Dev skips Business Requirements.
    expect(fake.moved).toEqual([
      'Approved for Development',
      'Engineering Requirements',
      'Detailed Design',
      'Design Review',
      'Construction',
    ]);
    expect(fake.toasts).toEqual(['CRUISE-2392 is in Construction.']);
  });

  it('goes straight to Construction where the Bug workflow does', async () => {
    const fake = jira(BUG, 'Backlog');
    await walk(fake.host);
    expect(fake.moved).toEqual(['Approved for Development', 'Construction']);
  });

  it('never moves an issue to Open or Backlog: they’re where a walk starts', async () => {
    const fake = jira({ Open: ['Backlog'] }, 'Open');
    await expect(walk(fake.host)).rejects.toThrow(
      'Jira offers no move from Open toward Construction.',
    );
    expect(fake.moved).toEqual([]);
  });

  it('stops where a move asks for time, for Relay’s Move dialog', async () => {
    const fake = jira(GENERIC, 'Design Review', (to) =>
      to === 'Construction' ? { state: 'asks', missing: ['a worklog'] } : null,
    );
    await expect(walk(fake.host)).resolves.toEqual({
      moveAsks: { key: 'CRUISE-2392', statusId: status('Construction').id },
    });
    expect(fake.at()).toBe('Design Review');
  });

  it('stops quietly where the user turns a move down', async () => {
    const fake = jira(GENERIC, 'Open', (to) =>
      to === 'Engineering Requirements'
        ? { status: 'denied', requestId: 'r1', message: 'Turned down.' }
        : null,
    );
    await expect(walk(fake.host)).resolves.toEqual({
      key: 'CRUISE-2392',
      status: 'Approved for Development',
      denied: true,
    });
    expect(fake.toasts).toEqual([]);
  });

  it('says why when the issue is off the way, or Jira refuses', async () => {
    await expect(walk(jira(GENERIC, 'Code Review').host)).rejects.toThrow(
      'CRUISE-2392 is in Code Review, which isn’t on the way to Construction.',
    );
    await expect(
      walk(
        jira(GENERIC, 'Open', () => ({
          state: 'refused',
          error: 'The release is frozen.',
        })).host,
      ),
    ).rejects.toThrow('The release is frozen.');
  });
});
