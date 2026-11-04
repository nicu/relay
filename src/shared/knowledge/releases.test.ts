import { describe, expect, it } from 'vitest';
import { day, knowledgeBuilder } from '../../test/knowledge/answers';
import { buildReleaseIndex, effectiveTime, releaseName } from './releases';

function index() {
  const k = knowledgeBuilder();
  k.version('PAY', '2.3.0', '2026-08-04', true);
  k.version('PAY', 'v2.4.0', null, false);
  k.version('TRV', '2.3.0', '2026-08-10', true);
  k.tag('relay-web', 'v2.3.0', 'a1', day('2026-08-04'));
  k.tag('relay-web', 'nightly', 'n1', day('2026-08-05'));
  k.tag('relay-api', 'release-1.0', 'b1', day('2026-07-01'));
  k.commit(
    {
      repo: 'relay-web',
      sha: 'c1',
      subject: 'Old',
      mainline: true,
      firstTag: 'v2.3.0',
    },
    day('2026-08-01'),
  );
  k.commit(
    {
      repo: 'relay-web',
      sha: 'c2',
      subject: 'New',
      mainline: true,
      firstTag: null,
    },
    day('2026-09-01'),
  );
  k.commit(
    {
      repo: 'relay-api',
      sha: 'd1',
      subject: 'One',
      mainline: true,
      firstTag: 'release-1.0',
    },
    day('2026-06-30'),
  );
  return buildReleaseIndex(k.build().items);
}

describe('release names', () => {
  it.each([
    ['v2.3.0', '2.3.0'],
    ['2.3.0', '2.3.0'],
    ['release-2.3.0', '2.3.0'],
    ['release/2.3.0', '2.3.0'],
    ['V1.4', '1.4'],
    ['nightly', 'nightly'],
  ])('%s is %s', (name, normal) => {
    expect(releaseName(name)).toBe(normal);
  });
});

describe('the release index', () => {
  const releases = index();

  it('keeps each project’s versions by normalised name', () => {
    expect(releases.version('PAY', 'v2.3.0')).toMatchObject({
      id: 'release:PAY/2.3.0',
      released: true,
    });
    expect(releases.version('PAY', '2.4.0')).toMatchObject({
      name: '2.4.0',
      date: null,
      released: false,
    });
  });

  it('maps a repository to the projects its release tags match', () => {
    expect(releases.projectsOf('relay-web')).toEqual(['PAY', 'TRV']);
    expect(releases.projectsOf('relay-api')).toEqual([]);
  });

  it('finds a commit’s release by its first tag, and none before it is tagged', () => {
    expect(releases.ofCommit('relay-web', 'c1')?.id).toBe('release:PAY/2.3.0');
    expect(releases.ofCommit('relay-web', 'c2')).toBeUndefined();
  });

  it('makes a tag no version matches a release of its repository, dated by the tag', () => {
    expect(releases.ofCommit('relay-api', 'd1')).toEqual({
      id: 'release:relay-api/1.0',
      project: 'relay-api',
      name: '1.0',
      date: '2026-07-01',
      released: true,
    });
  });

  it('says which repositories ship in releases', () => {
    expect(releases.releases('relay-web')).toBe(true);
    expect(releases.releases('elsewhere')).toBe(false);
  });

  it('lists releases oldest first, undated last', () => {
    expect(releases.all().map((one) => one.id)).toEqual([
      'release:relay-api/1.0',
      'release:PAY/2.3.0',
      'release:TRV/2.3.0',
      'release:PAY/2.4.0',
    ]);
  });
});

describe('a passage’s effective time', () => {
  const releases = index();
  const written = day('2026-07-20');

  it('is its release’s date when it has one', () => {
    const time = effectiveTime(
      {
        writtenAt: written,
        context: {
          issue: {
            key: 'PAY-1',
            category: 'done',
            resolution: 'Done',
            fixVersions: ['2.3.0'],
            project: 'PAY',
          },
        },
      },
      releases,
    );
    expect(time).toMatchObject({
      at: Date.parse('2026-08-04T00:00:00Z'),
      basis: 'release',
    });
  });

  it('is the merge for a mainline commit in no release, else when it was written', () => {
    expect(
      effectiveTime(
        {
          writtenAt: written,
          context: { commit: { repo: 'relay-web', sha: 'c2', mainline: true } },
        },
        releases,
      ),
    ).toEqual({ at: written, basis: 'merge', release: null });
    expect(
      effectiveTime(
        {
          writtenAt: written,
          context: {
            issue: {
              key: 'PAY-2',
              category: 'new',
              resolution: null,
              fixVersions: ['2.4.0'],
              project: 'PAY',
            },
          },
        },
        releases,
      ),
    ).toMatchObject({
      at: written,
      basis: 'written',
      release: { name: '2.4.0' },
    });
  });
});
