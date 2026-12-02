// @vitest-environment node
// The example plugin (examples/status-walk/, docs/plans/status-walk-plugin.md)
// as Relay runs it: read from its folder, its code in the plugin sandbox,
// `relay` answered here as main would.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { readPluginFolder } from '../install';
import { createPluginSandbox, type SandboxHost } from '../sandbox';

vi.mock('electron', () => {
  throw new Error('The example needs no Electron.');
});

const FOLDER = path.join(__dirname, '../../../../examples/status-walk');
const CODE = readFileSync(path.join(FOLDER, 'index.js'), 'utf8');
const WORKFLOW = ['To Do', 'Ready', 'In Construction', 'Done'].map(
  (name, at) => ({ id: String(at + 1), name }),
);

/** Main's side: the issue's status, moving it as `issues.moveNow` answers. */
function jira(start: string, moveNow?: (to: string) => unknown) {
  let status = start;
  const calls: string[] = [];
  const answer = (method: string, args: unknown[]): unknown => {
    const [name, params] = args as [string, { statusId?: string }];
    calls.push(method === 'toast' ? `toast ${String(args[0])}` : name);
    if (method === 'query') return { issue: { status: { name: status } } };
    if (name === 'issues.transitions')
      return { state: 'ready', moves: WORKFLOW };
    if (name === 'issues.moveNow') {
      const to = WORKFLOW.find((one) => one.id === params.statusId)!;
      const custom = moveNow?.(to.name);
      if (custom) return custom;
      status = to.name;
      return { state: 'moved', status: to };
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
  return { host, calls, status: () => status };
}

const walk = (host: SandboxHost, key = 'NW-121') =>
  createPluginSandbox('status-walk', CODE, host).run('walk', {
    params: null,
    context: { key, statusId: '1', status: 'To Do' },
    origin: 'window',
  });

describe('the status walk example', () => {
  it('is a plugin Relay reads, its button on every step but the last', () => {
    const manifest = readPluginFolder(FOLDER, new Set(['worklogs-csv']));
    expect(manifest.contributions[0]).toMatchObject({
      slot: 'issue.status',
      statuses: ['To Do', 'Ready'],
    });
  });

  it('moves one status at a time until the last, waiting for each', async () => {
    const fake = jira('To Do');
    await expect(walk(fake.host)).resolves.toEqual({
      key: 'NW-121',
      status: 'In Construction',
    });
    expect(fake.status()).toBe('In Construction');
    expect(fake.calls).toEqual([
      'issueFields',
      'issues.transitions',
      'issues.moveNow',
      'issues.transitions',
      'issues.moveNow',
      'toast NW-121 is in In Construction.',
    ]);
  });

  it('stops where a move asks for time, for Relay’s Move dialog', async () => {
    const fake = jira('Ready', (to) =>
      to === 'In Construction'
        ? { state: 'asks', missing: ['a worklog'] }
        : null,
    );
    await expect(walk(fake.host)).resolves.toEqual({
      moveAsks: { key: 'NW-121', statusId: '3' },
    });
    expect(fake.status()).toBe('Ready');
  });

  it('says why when the issue is off the way, or Jira refuses', async () => {
    await expect(walk(jira('Done').host)).rejects.toThrow(
      'NW-121 is in Done, which isn’t on the way to In Construction.',
    );
    await expect(
      walk(
        jira('To Do', () => ({
          state: 'refused',
          error: 'The release is frozen.',
        })).host,
      ),
    ).rejects.toThrow('The release is frozen.');
  });
});
