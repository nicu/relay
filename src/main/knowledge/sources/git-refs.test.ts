// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { candidateRelease, readRefs } from './git-refs';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse('2026-01-01T00:00:00Z');

/** A real repository with a clock a day per commit. */
function tempRepo() {
  const path = mkdtempSync(join(tmpdir(), 'relay-git-refs-'));
  dirs.push(path);
  let day = 0;
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: path,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: new Date(START + day * DAY).toISOString(),
        GIT_COMMITTER_DATE: new Date(START + day * DAY).toISOString(),
        GIT_CONFIG_NOSYSTEM: '1',
      },
      encoding: 'utf8',
    }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'ana@example.com');
  git('config', 'user.name', 'Ana Silva');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgsign', 'false');
  const commit = (message: string) => {
    day++;
    writeFileSync(join(path, 'CHANGES.md'), `${message}\n`, { flag: 'a' });
    git('add', '.');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  return { path, git, commit };
}

describe('candidateRelease', () => {
  it('reads the release a pre-release tag leads to', () => {
    expect(candidateRelease('v2.4.0-rc2')).toBe('2.4.0');
    expect(candidateRelease('release-2.4.0-beta.1')).toBe('2.4.0');
    expect(candidateRelease('v2.4.0')).toBeNull();
    expect(candidateRelease('nightly')).toBeNull();
  });
});

describe('readRefs', () => {
  it('lists branches with their own commits, whether merged, and the newest candidate of an untagged release', async () => {
    const { path, git, commit } = tempRepo();
    const first = commit('PAY-1 Start');
    git('tag', '-a', 'v1.0.0', '-m', '1.0.0');
    git('checkout', '-q', '-b', 'pay-2-retry');
    commit('PAY-2 Retry the refund');
    git('checkout', '-q', 'main');
    git('merge', '--no-ff', '-q', '-m', 'Merge pay-2-retry', 'pay-2-retry');
    git('tag', '-a', 'v1.1.0-rc1', '-m', 'rc1');
    commit('PAY-3 Receipts');
    git('tag', '-a', 'v1.1.0-rc2', '-m', 'rc2');
    git('checkout', '-q', '-b', 'pay-4-lock');
    commit('PAY-4 Release the lock');
    commit('PAY-4 Cover it');
    git('checkout', '-q', 'main');
    const head = git('rev-parse', 'HEAD');

    const refs = await readRefs(path, 'relay-web', head, [first]);
    expect(refs.base).toBe('main');
    const byName = new Map(refs.branches.map((b) => [b.name, b]));
    expect([...byName.keys()]).toEqual(['pay-2-retry', 'pay-4-lock']);
    expect(byName.get('pay-2-retry')).toMatchObject({
      merged: true,
      remote: false,
      commits: [],
    });
    expect(byName.get('pay-4-lock')!.merged).toBe(false);
    expect(byName.get('pay-4-lock')!.commits.map((c) => c.subject)).toEqual([
      'PAY-4 Cover it',
      'PAY-4 Release the lock',
    ]);
    // rc2 is the newest of 1.1.0; it holds everything since v1.0.0.
    expect(refs.candidates).toHaveLength(1);
    expect(refs.candidates[0]).toMatchObject({
      name: 'v1.1.0-rc2',
      release: '1.1.0',
    });
    expect(refs.candidates[0].commits).toHaveLength(3);
  });

  it('leaves out a release that is already tagged', async () => {
    const { path, git, commit } = tempRepo();
    commit('PAY-1 Start');
    git('tag', '-a', 'v1.0.0-rc1', '-m', 'rc1');
    const released = commit('PAY-2 Done');
    git('tag', '-a', 'v1.0.0', '-m', '1.0.0');
    const refs = await readRefs(path, 'relay-web', released, [released]);
    expect(refs.candidates).toEqual([]);
  });
});
