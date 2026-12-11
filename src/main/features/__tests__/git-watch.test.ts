// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { STARTER_PLAYBOOKS } from '../../../shared/playbooks';
import { readBranches, registerGitWatch } from '../git-watch';
import type { Notice } from '../../../shared/notices';

vi.mock('electron', () => {
  throw new Error('The git watcher needs no Electron.');
});

// The git watcher (docs/plans/playbooks.md › Triggers) on a real repository:
// the first read is a baseline; a new branch naming an issue offers Start
// work, and its merge Ready for review, each once.

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function tempRepo() {
  const path = mkdtempSync(join(tmpdir(), 'relay-git-watch-'));
  dirs.push(path);
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: path,
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' },
      encoding: 'utf8',
    }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'ana@example.com');
  git('config', 'user.name', 'Ana');
  git('config', 'commit.gpgsign', 'false');
  const commit = (message: string) => {
    writeFileSync(join(path, `${Date.now()}-${Math.random()}.txt`), message);
    git('add', '.');
    git('commit', '-q', '-m', message);
  };
  commit('Start');
  return { repo: { id: 'repo-1', name: 'web', path }, git, commit };
}

function setup(repo: { id: string; name: string; path: string }) {
  const notices: Notice[] = [];
  const settings = new Map<string, unknown>();
  const prefs = {
    ...DEFAULT_PREFERENCES,
    repositories: [repo],
    notifyFor: 'off' as const,
  };
  const watcher = registerGitWatch(
    {
      settings: {
        get: (key: string) => settings.get(key),
        set: (key: string, value: unknown) => void settings.set(key, value),
      },
      stores: {
        get: (id: string) => (id === 'playbooks' ? STARTER_PLAYBOOKS : prefs),
        subscribe: () => undefined,
      },
      commands: {
        handle: () => undefined,
        run: async (id: string, params: never) => {
          if (id === 'notify.post') notices.push(params);
        },
      },
      scope: { interval: () => undefined, add: () => undefined },
    } as never,
    {
      issue: (key) => (key === 'INS-7' ? { summary: 'Refunds' } : null),
      watchFolder: () => null,
    },
  );
  return { notices, rescan: watcher.rescan };
}

describe('readBranches', () => {
  it('reads each branch, merged once its work is on main', async () => {
    const { repo, git, commit } = tempRepo();
    git('checkout', '-q', '-b', 'ins-7-refunds');
    commit('INS-7 Refunds');
    git('checkout', '-q', 'main');
    let read = await readBranches(repo);
    expect(read?.find((b) => b.name === 'ins-7-refunds')?.merged).toBe(false);
    git('merge', '-q', '--no-ff', '-m', 'Merge INS-7', 'ins-7-refunds');
    read = await readBranches(repo);
    expect(read?.find((b) => b.name === 'ins-7-refunds')?.merged).toBe(true);
  });
});

describe('the git watcher', () => {
  it('baselines, then offers Start work on a new branch and Ready for review on its merge, once each', async () => {
    const { repo, git, commit } = tempRepo();
    git('branch', 'ins-7-old');
    const { notices, rescan } = setup(repo);
    // The first read: branches already there offer nothing.
    await rescan();
    expect(notices).toEqual([]);

    git('checkout', '-q', '-b', 'ins-7-refunds');
    // Another site's issue (not stored here): nothing.
    git('branch', 'other-99-x');
    commit('INS-7 Refunds');
    await rescan();
    expect(notices.map((notice) => notice.message)).toEqual([
      'INS-7 has a new branch, ins-7-refunds. Run “Start work”?',
    ]);
    // It asks: shown whether or not Relay is in front, until answered.
    expect(notices[0]).toMatchObject({
      title: 'Start work on INS-7?',
      when: 'always',
      sticky: true,
      open: {
        id: 'playbooks.open',
        params: { id: 'start-work', key: 'INS-7' },
      },
      actions: [{ label: 'Run Start work' }],
    });

    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', 'Merge INS-7', 'ins-7-refunds');
    await rescan();
    await rescan();
    expect(notices.map((notice) => notice.message).slice(1)).toEqual([
      "INS-7's branch ins-7-refunds is merged. Run “Ready for review”?",
    ]);
  });
});

describe('watching linked repositories', () => {
  it('watches only what is linked now when the list changes while git answers', async () => {
    const one = tempRepo().repo;
    const two = { ...tempRepo().repo, id: 'repo-2' };
    let prefs = { ...DEFAULT_PREFERENCES, repositories: [one] };
    const listeners: ((id: string) => void)[] = [];
    const watched: string[] = [];
    registerGitWatch(
      {
        settings: { get: () => undefined, set: () => undefined },
        stores: {
          get: (id: string) => (id === 'playbooks' ? [] : prefs),
          subscribe: (listener: (id: string) => void) =>
            void listeners.push(listener),
        },
        commands: { handle: () => undefined, run: async () => undefined },
        scope: {
          closed: false,
          interval: () => undefined,
          add: () => undefined,
        },
      } as never,
      {
        issue: () => null,
        watchFolder: (dir) => {
          watched.push(dir);
          return () => undefined;
        },
      },
    );
    // Relinked before git answered for the first: only the second is watched.
    prefs = { ...prefs, repositories: [two] };
    for (const listener of listeners) listener('app.preferences');
    await vi.waitFor(() => expect(watched).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 200));
    expect(watched).toHaveLength(1);
    expect(watched[0]).toContain(two.path.split('/').at(-1));
  });
});
