// @vitest-environment node
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ItemOf, SourceItem } from '../../../shared/knowledge/types';
import { testDatabase } from '../../../test/db';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createSyncStateRepository } from '../../db/sync-state';
import {
  createGitKnowledgeSource,
  gitStateTopic,
  type GitSourceState,
} from './git';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse('2026-01-01T00:00:00Z');

/** A real repository in a temporary folder, with a clock a day per step. */
function tempRepo(name = 'relay-web') {
  const path = mkdtempSync(join(tmpdir(), 'relay-knowledge-git-'));
  dirs.push(path);
  let day = 0;
  const env = () => {
    const date = new Date(START + day * DAY).toISOString();
    return {
      ...process.env,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
      GIT_CONFIG_NOSYSTEM: '1',
    };
  };
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: path,
      env: env(),
      encoding: 'utf8',
    }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'Ana@Example.com');
  git('config', 'user.name', 'Ana Silva');
  git('config', 'core.autocrlf', 'false');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgsign', 'false');
  const write = (files: Record<string, string | Buffer | null>) => {
    for (const [file, text] of Object.entries(files)) {
      const full = join(path, file);
      if (text == null) unlinkSync(full);
      else {
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, text);
      }
    }
  };
  return {
    repo: { id: `repo-${name}`, name, path },
    git,
    /** Writes (or with null removes) files, commits them, and returns the sha. */
    commit(
      message: string,
      files: Record<string, string | Buffer | null> = {},
    ) {
      day++;
      write(files);
      git('add', '-A');
      git('commit', '-q', '--allow-empty', '-m', message);
      return git('rev-parse', 'HEAD');
    },
    tag(tagName: string, annotated = false) {
      day++;
      if (annotated) git('tag', '-a', tagName, '-m', tagName);
      else git('tag', tagName);
    },
  };
}

function setup() {
  const db = testDatabase();
  const log = createKnowledgeRepository(db);
  const state = createSyncStateRepository(db);
  const source = createGitKnowledgeSource({ log, state, now: () => 1 });
  const items = () => log.latestItems();
  const item = <K extends SourceItem['kind']>(id: string) =>
    items().find((one) => one.id === id) as ItemOf<K> | undefined;
  const commits = () =>
    items().filter(
      (one): one is ItemOf<'git.commit'> => one.kind === 'git.commit',
    );
  const commitOf = (sha: string) =>
    commits().find((one) => one.content.sha === sha);
  return { db, log, state, source, items, item, commits, commitOf };
}

describe('git ingest', () => {
  it('reads every commit the default branch contains, merges with their first parent', async () => {
    const r = tempRepo();
    const first = r.commit('First', { 'src/a.ts': 'export const a = 1;\n' });
    r.git('checkout', '-q', '-b', 'feature');
    const renamed = r.commit('PAY-7 rename a\n\nWhy: clearer.', {
      'src/a.ts': null,
      'src/b.ts': 'export const a = 1;\n',
    });
    r.git('checkout', '-q', 'main');
    const third = r.commit('Docs', { 'README.md': '# Relay\n' });
    r.git('merge', '-q', '--no-ff', 'feature', '-m', 'Merge feature');
    const merge = r.git('rev-parse', 'HEAD');
    r.git('checkout', '-q', '-b', 'unmerged');
    const unmerged = r.commit('Not merged', { 'src/c.ts': 'x' });

    const { source, commits, commitOf } = setup();
    const result = await source.sync({ repos: [r.repo] });
    expect(result.errors).toEqual([]);

    // The current branch is `unmerged`, but the default branch is main.
    expect(commits()).toHaveLength(4);
    expect(commitOf(unmerged)).toBeUndefined();

    const rename = commitOf(renamed)!;
    expect(rename.id).toBe(`git:relay-web@${renamed.slice(0, 12)}`);
    expect(rename.author).toEqual({
      kind: 'git',
      value: 'ana@example.com',
      name: 'Ana Silva',
    });
    expect(rename.occurredAt).toBe(START + 2 * DAY);
    expect(rename.content).toEqual({
      repo: 'relay-web',
      sha: renamed,
      parents: [first],
      subject: 'PAY-7 rename a',
      body: 'Why: clearer.',
      mainline: true,
      firstTag: null,
      files: [{ path: 'src/b.ts', change: 'R', from: 'src/a.ts' }],
    });
    const merged = commitOf(merge)!;
    expect(merged.content.parents).toEqual([third, renamed]);
    expect(merged.content.files).toEqual([
      { path: 'src/b.ts', change: 'R', from: 'src/a.ts' },
    ]);
    expect(commitOf(third)!.content.files).toEqual([
      { path: 'README.md', change: 'A' },
    ]);
  });

  it("names each commit's first release tag, and re-emits commits a new tag claims", async () => {
    const r = tempRepo();
    const one = r.commit('One', { 'src/a.ts': '1' });
    r.tag('v1.0.0', true);
    r.tag('nightly');
    const two = r.commit('Two', { 'src/a.ts': '2' });
    const three = r.commit('Three', { 'src/a.ts': '3' });

    const { source, log, item, commitOf, items } = setup();
    await source.sync({ repos: [r.repo] });
    expect(commitOf(one)!.content.firstTag).toBe('v1.0.0');
    expect(commitOf(two)!.content.firstTag).toBeNull();
    expect(items().filter((one) => one.kind === 'git.tag')).toHaveLength(1);
    const tag = item<'git.tag'>('git:relay-web#tag/v1.0.0')!;
    expect(tag.content).toEqual({
      repo: 'relay-web',
      name: 'v1.0.0',
      sha: one,
    });
    expect(tag.author?.value).toBe('ana@example.com');

    r.tag('release-1.1.0');
    const result = await source.sync({ repos: [r.repo] });
    // The tag, two commits it now holds, and its changed file.
    expect(result.appended).toBe(4);
    expect(commitOf(two)!.content.firstTag).toBe('release-1.1.0');
    expect(commitOf(three)!.content.firstTag).toBe('release-1.1.0');
    expect(commitOf(one)!.content.firstTag).toBe('v1.0.0');
    const id = `git:relay-web@${two.slice(0, 12)}`;
    expect(log.itemVersions(id).map((v) => v.item.content)).toMatchObject([
      { firstTag: null },
      { firstTag: 'release-1.1.0' },
    ]);
  });

  it('reads files at HEAD, only those that changed, and marks those gone', async () => {
    const r = tempRepo();
    r.commit('Start', {
      'src/a.ts': 'export const a = 1;\n',
      'docs/guide.md': '# Guide\n',
    });
    const { source, item, log } = setup();
    await source.sync({ repos: [r.repo] });
    const a = item<'git.file'>('git:relay-web#HEAD/src/a.ts')!;
    expect(a.content).toMatchObject({
      repo: 'relay-web',
      rev: 'HEAD',
      path: 'src/a.ts',
      text: 'export const a = 1;\n',
    });
    expect(a.content.blob).toMatch(/^[0-9a-f]{40}$/);
    expect(a.content.deleted).toBeUndefined();
    expect(a.occurredAt).toBe(START + DAY);

    r.commit('Change a, drop the guide', {
      'src/a.ts': 'export const a = 2;\n',
      'docs/guide.md': null,
    });
    // The new commit, a's new text, the guide's deletion.
    expect((await source.sync({ repos: [r.repo] })).appended).toBe(3);
    expect(item<'git.file'>('git:relay-web#HEAD/src/a.ts')!.occurredAt).toBe(
      START + 2 * DAY,
    );
    const guide = item<'git.file'>('git:relay-web#HEAD/docs/guide.md')!;
    expect(guide.content).toMatchObject({ text: '', blob: '', deleted: true });
    expect(guide.occurredAt).toBe(START + 2 * DAY);
    expect(log.itemVersions(guide.id)).toHaveLength(2);
  });

  it("reads each release's files that changed since the release before", async () => {
    const r = tempRepo();
    r.commit('One', { 'src/a.ts': 'a1', 'src/b.ts': 'b1' });
    r.tag('v1.0.0');
    r.commit('Two', { 'src/a.ts': 'a2', 'src/c.ts': 'c2' });
    r.tag('v1.1.0');
    r.commit('Three', { 'src/b.ts': 'b3' });

    const { source, items, item } = setup();
    await source.sync({ repos: [r.repo] });
    const atTag = (tag: string) =>
      items()
        .filter((one) => one.id.startsWith(`git:relay-web#${tag}/`))
        .map((one) => one.id.slice(`git:relay-web#${tag}/`.length));
    expect(atTag('v1.0.0')).toEqual(['src/a.ts', 'src/b.ts']);
    expect(atTag('v1.1.0')).toEqual(['src/a.ts', 'src/c.ts']);
    expect(
      item<'git.file'>('git:relay-web#v1.1.0/src/a.ts')!.content,
    ).toMatchObject({
      rev: 'v1.1.0',
      text: 'a2',
    });
    expect(atTag('HEAD')).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);

    r.tag('v1.2.0');
    await source.sync({ repos: [r.repo] });
    expect(atTag('v1.2.0')).toEqual(['src/b.ts']);
  });

  it('adds nothing when nothing changed, and gives the same items from scratch', async () => {
    const r = tempRepo();
    r.commit('One', { 'src/a.ts': 'a1', 'README.md': '# r' });
    r.tag('v1.0.0');
    r.commit('Two', { 'src/a.ts': 'a2' });

    const first = setup();
    const start = await first.source.sync({ repos: [r.repo] });
    expect(start.appended).toBeGreaterThan(0);
    expect((await first.source.sync({ repos: [r.repo] })).appended).toBe(0);
    const state: GitSourceState = first.state;
    expect(state.cursor(gitStateTopic('relay-web'))).toBeTruthy();

    const again = setup();
    await again.source.sync({ repos: [r.repo] });
    expect(again.items()).toEqual(first.items());
  });

  it('reads code, config, docs and templates, never dependencies, builds, lockfiles or binaries', async () => {
    const r = tempRepo();
    const big = `${'x'.repeat(256 * 1024)}y`;
    r.commit('Everything', {
      'src/page.tsx': 'x',
      'src/Service.cs': 'x',
      'config/payments.yaml': 'x',
      'appsettings.Production.json': '{}',
      '.env': 'A=1',
      '.env.production': 'A=2',
      'Cargo.toml': 'x',
      'docs/a.mdx': 'x',
      'templates/receipt.hbs': 'x',
      'src/Email/Policy.cshtml': 'x',
      'src/page.html': 'x',
      'node_modules/lib/index.js': 'x',
      'dist/app.js': 'x',
      'src/bin/tool.ts': 'x',
      'src/obj/Thing.cs': 'x',
      'vendor/lib.ts': 'x',
      'src/__generated__/schema.ts': 'x',
      'package-lock.json': '{}',
      'pnpm-lock.yaml': 'x',
      'public/app.min.js': 'x',
      'src/Form.Designer.cs': 'x',
      'logo.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]),
      'data/blob.json': Buffer.from([0x7b, 0, 0x7d]),
      'src/huge.ts': big,
      'notes.txt': 'x',
    });
    const { source, items } = setup();
    await source.sync({ repos: [r.repo] });
    expect(
      items()
        .filter((one) => one.id.startsWith('git:relay-web#HEAD/'))
        .map((one) => one.id.slice('git:relay-web#HEAD/'.length)),
    ).toEqual([
      '.env',
      '.env.production',
      'Cargo.toml',
      'appsettings.Production.json',
      'config/payments.yaml',
      'docs/a.mdx',
      'src/Email/Policy.cshtml',
      'src/Service.cs',
      'src/page.tsx',
      'templates/receipt.hbs',
    ]);
  });

  it('reports a missing folder or one that is no repository, and still reads the rest', async () => {
    const r = tempRepo();
    r.commit('One', { 'src/a.ts': 'a' });
    const plain = mkdtempSync(join(tmpdir(), 'relay-knowledge-plain-'));
    dirs.push(plain);
    const { source, commits } = setup();
    const result = await source.sync({
      repos: [
        { id: 'r1', name: 'gone', path: join(plain, 'nowhere') },
        { id: 'r2', name: 'plain', path: plain },
        r.repo,
      ],
    });
    expect(result.errors.map((one) => one.repo)).toEqual(['gone', 'plain']);
    expect(result.errors[0].error).toMatch(/doesn't exist/);
    expect(result.errors[1].error).toMatch(/isn't a git repository/);
    expect(commits()).toHaveLength(1);
  });

  it('reports progress and stops when told to', async () => {
    const r = tempRepo();
    r.commit('One', { 'src/a.ts': 'a' });
    r.commit('Two', { 'src/a.ts': 'b' });
    const { source } = setup();
    const labels: string[] = [];
    await source.sync({
      repos: [r.repo],
      onProgress: ({ label }) => labels.push(label),
    });
    expect(labels).toContain('Reading relay-web · 2 of 2 commits');
    expect(labels).toContain('Reading relay-web · 1 of 1 files');

    const stopped = new AbortController();
    stopped.abort();
    await expect(
      setup().source.sync({ repos: [r.repo], signal: stopped.signal }),
    ).rejects.toThrow();
  });
});
