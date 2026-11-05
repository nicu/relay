import { describe, expect, it } from 'vitest';
import { day, logBuilder, PEOPLE } from '../../test/knowledge/log';
import {
  buildLinkIndex,
  codeIssues,
  issueCode,
  matchingFiles,
  timeline,
  topicPage,
  topics,
} from './links';

/** Payments: an epic, two stories and a bug, their commits, two releases. */
function payments() {
  const k = logBuilder();
  k.version('PAY', '2.3.0', '2026-08-04', true);
  k.version('PAY', '2.4.0', '2026-10-01', false);
  k.tag('web', 'v2.3.0', 'c2', day('2026-08-04'));
  k.issue({ key: 'PAY-1', summary: 'Card payments', issueType: 'Epic' });
  k.issue({
    key: 'PAY-7',
    summary: 'Amex goes through 3DS',
    epicKey: 'PAY-1',
    components: ['Checkout'],
    fixVersions: ['2.3.0'],
    status: { name: 'Done', category: 'done' },
  });
  k.issue({
    key: 'PAY-9',
    summary: 'Retry the 3DS challenge',
    epicKey: 'PAY-1',
    components: ['Checkout'],
    labels: ['3ds'],
  });
  k.issue({ key: 'PAY-12', summary: 'Receipts', labels: ['3ds'] });
  k.comment(
    'PAY-12',
    '1',
    'Same cause as PAY-9, see there.',
    PEOPLE.ANA,
    day('2026-09-02'),
  );
  const commit = (
    sha: string,
    subject: string,
    at: string,
    files: string[],
    mainline = true,
  ) =>
    k.commit(
      {
        repo: 'web',
        sha,
        subject,
        mainline,
        firstTag: ['c1', 'c2'].includes(sha) ? 'v2.3.0' : null,
        files: files.map((path) => ({ path, change: 'M' as const })),
      },
      day(at),
    );
  commit('c1', 'PAY-7: send Amex through 3DS', '2026-07-20', [
    'src/threeds/brands.ts',
    'package-lock.json',
  ]);
  commit('c2', 'Merge pull request #4 from web/PAY-7-amex', '2026-07-21', [
    'src/threeds/brands.ts',
  ]);
  commit('c3', 'PAY-9 retry the challenge twice (UTF-8 safe)', '2026-09-01', [
    'src/threeds/brands.ts',
    'src/threeds/retry.ts',
  ]);
  commit('c4', 'wip PAY-9', '2026-09-03', ['src/threeds/retry.ts'], false);
  // Many issues change the lockfile: it relates none of them.
  for (let at = 0; at < 21; at++) {
    k.issue({ key: `OPS-${at + 1}`, summary: 'Bump' });
    commit(`o${at}`, `OPS-${at + 1} bump`, '2026-06-01', ['package-lock.json']);
  }
  k.changelog('PAY-7', [
    {
      id: '1',
      at: day('2026-07-22'),
      author: null,
      field: 'status',
      from: 'In Progress',
      to: 'Done',
    },
    {
      id: '2',
      at: day('2026-08-20'),
      author: null,
      field: 'status',
      from: 'Done',
      to: 'In Progress',
    },
    {
      id: '3',
      at: day('2026-08-25'),
      author: null,
      field: 'Fix Version',
      from: '2.3.0',
      to: '2.4.0',
    },
  ]);
  k.tree('web', ['src/threeds/brands.ts', 'src/threeds/retry.ts']);
  return buildLinkIndex(k.build());
}

describe('an issue’s code', () => {
  it('lists the commits naming its key, the files they changed and the release that first holds them', () => {
    const code = issueCode(payments(), 'PAY-7')!;
    expect(
      code.commits.map((one) => [one.sha, one.release?.name ?? null]),
    ).toEqual([
      ['c2', '2.3.0'],
      ['c1', '2.3.0'],
    ]);
    expect(
      code.files.map((one) => [one.path, one.commits, one.current]),
    ).toEqual([
      ['src/threeds/brands.ts', 2, true],
      ['package-lock.json', 1, false],
    ]);
    expect(code.releases.map((one) => one.name)).toEqual(['2.3.0']);
  });

  it('is an epic’s issues’ code too, without them as related', () => {
    const code = issueCode(payments(), 'PAY-1')!;
    expect(code.commits.map((one) => one.sha)).toEqual([
      'c4',
      'c3',
      'c2',
      'c1',
    ]);
    expect(code.files[0]).toMatchObject({
      path: 'src/threeds/brands.ts',
      commits: 3,
    });
    expect(code.related.map((one) => one.issue.key)).not.toContain('PAY-7');
  });

  it('names only keys of issues Relay has, and keeps branch-only commits marked', () => {
    const code = issueCode(payments(), 'PAY-9')!;
    expect(code.commits.map((one) => [one.sha, one.merged, one.keys])).toEqual([
      ['c4', false, ['PAY-9']],
      ['c3', true, ['PAY-9']],
    ]);
  });

  it('relates issues that name each other or changed the same files, never by a hub', () => {
    const index = payments();
    expect(
      issueCode(index, 'PAY-9')!.related.map((one) => [
        one.issue.key,
        one.why,
        one.files,
      ]),
    ).toEqual([
      ['PAY-12', ['named-by'], 0],
      ['PAY-7', ['files'], 1],
    ]);
    // The lockfile 22 issues changed relates PAY-7 to none of them.
    expect(
      issueCode(index, 'PAY-7')!.related.map((one) => one.issue.key),
    ).toEqual(['PAY-9']);
    expect(issueCode(index, 'NOPE-1')).toBeNull();
  });
});

describe('code’s issues', () => {
  it('lists what changed a file or a folder, and the issues their commits name', () => {
    const index = payments();
    const file = codeIssues(index, 'web', 'src/threeds/retry.ts');
    expect(file.commits.map((one) => one.sha)).toEqual(['c4', 'c3']);
    expect(file.issues.map((one) => [one.issue.key, one.commits])).toEqual([
      ['PAY-9', 2],
    ]);
    const folder = codeIssues(index, null, 'src/threeds/');
    expect(folder.issues.map((one) => one.issue.key)).toEqual([
      'PAY-7',
      'PAY-9',
    ]);
    expect(matchingFiles(index, 'RETRY').map((one) => one.path)).toEqual([
      'src/threeds/retry.ts',
    ]);
  });
});

describe('topics', () => {
  it('are epics, components and labels, with their issues and commits', () => {
    const index = payments();
    expect(
      topics(index)
        .filter((one) => !one.id.startsWith('label:') || one.name === '3ds')
        .map((one) => [one.id, one.name, one.issues, one.commits]),
    ).toEqual([
      ['epic:PAY-1', 'Card payments', 2, 4],
      ['component:PAY/Checkout', 'Checkout', 2, 4],
      ['label:3ds', '3ds', 2, 2],
    ]);
    expect(topics(index, 'check').map((one) => one.id)).toEqual([
      'component:PAY/Checkout',
    ]);
    const page = topicPage(index, 'epic:PAY-1')!;
    expect(page.issues.map((one) => [one.issue.key, one.commits])).toEqual([
      ['PAY-7', 2],
      ['PAY-9', 2],
    ]);
    expect(page.files.map((one) => one.path)).toEqual([
      'src/threeds/brands.ts',
      'src/threeds/retry.ts',
      'package-lock.json',
    ]);
    expect(topicPage(index, 'epic:NOPE')).toBeNull();
  });
});

describe('a timeline', () => {
  it('tells status and version moves, a reopening after a release, commits and releases, newest first', () => {
    const entries = timeline(payments(), ['PAY-7']);
    expect(entries.map((one) => [one.kind, one.text])).toEqual([
      ['version', 'PAY-7 planned for 2.4.0 (was 2.3.0)'],
      ['reopened', 'PAY-7 reopened after 2.3.0 shipped: Done → In Progress'],
      ['release', '2.3.0 released'],
      ['status', 'PAY-7: In Progress → Done'],
      ['commit', 'Merge pull request #4 from web/PAY-7-amex'],
      ['commit', 'PAY-7: send Amex through 3DS'],
      ['created', 'PAY-7 created: Amex goes through 3DS'],
    ]);
  });
});
