import { describe, expect, it } from 'vitest';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
  doc,
  issue,
  p,
} from '../../test/knowledge/fixture';
import { canonicalJson, stableHash } from './hash';
import {
  ExtractorError,
  extractorsHash,
  knowledgeHash,
  project,
} from './project';
import type { Extractors } from './types';

describe('the fixture index', () => {
  const set = project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS);

  it('matches its golden file', async () => {
    await expect(JSON.stringify(set, null, 2) + '\n').toMatchFileSnapshot(
      '../../test/knowledge/fixture.golden.json',
    );
  });

  it('gives each passage its issue or commit and their state', () => {
    const at = (itemId: string, locator: string) =>
      set.passages.find(
        (one) => one.itemId === itemId && one.locator === locator,
      );
    expect(at('jira:TRV-52', 'description/2.0')?.context.issue).toMatchObject({
      key: 'TRV-52',
      category: 'done',
    });
    expect(at('jira:TRV-52#comment/10012', 'body/0')?.context.issue?.key).toBe(
      'TRV-52',
    );
    expect(at('git:relay-web@9c1d2e0', 'message')?.context.commit).toEqual({
      repo: 'relay-web',
      sha: '9c1d2e0',
      mainline: true,
    });
  });
});

describe('determinism', () => {
  it('gives the same set whatever order the log and extractors come in', () => {
    const reversed: Extractors = {
      items: [...FIXTURE_EXTRACTORS.items].reverse(),
    };
    expect(knowledgeHash(project([...FIXTURE_ITEMS].reverse(), reversed))).toBe(
      knowledgeHash(project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS)),
    );
  });

  it('names passages by item and place, so an edit elsewhere keeps their ids', () => {
    const before = project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS);
    const edited = FIXTURE_ITEMS.map((item) =>
      item.id === 'jira:TRV-48'
        ? issue({ key: 'TRV-48', summary: 'Bundled, renamed' })
        : item,
    );
    const after = project(edited, FIXTURE_EXTRACTORS);
    const ids = (one: typeof before) =>
      one.passages
        .filter((passage) => passage.itemId === 'jira:TRV-52')
        .map((passage) => passage.id);
    expect(ids(after)).toEqual(ids(before));
  });

  it('changes the extractors hash when an extractor version changes', () => {
    const bumped: Extractors = {
      items: FIXTURE_EXTRACTORS.items.map((one) => ({
        ...one,
        version: one.version + 1,
      })),
    };
    expect(extractorsHash(bumped)).not.toBe(extractorsHash(FIXTURE_EXTRACTORS));
  });

  it('refuses an extractor that gives one place twice', () => {
    const twice: Extractors = {
      items: [
        {
          id: 'twice',
          version: 1,
          kinds: ['jira.issue'],
          extract: (item) => {
            const one = {
              kind: 'summary' as const,
              locator: 'summary',
              headingPath: [],
              text: item.id,
              author: null,
              writtenAt: 0,
            };
            return { passages: [one, one] };
          },
        },
      ],
    };
    expect(() => project(FIXTURE_ITEMS, twice)).toThrow(ExtractorError);
  });
});

describe('keys and hashes', () => {
  it('hash equal values equally, whatever their key order', () => {
    expect(
      canonicalJson({ b: 1, a: { d: [1, { f: 2, e: 1 }], c: undefined } }),
    ).toBe('{"a":{"d":[1,{"e":1,"f":2}]},"b":1}');
    expect(stableHash('a')).toHaveLength(28);
    expect(stableHash('a')).not.toBe(stableHash('b'));
  });

  it('take an issue with no description as just its summary', () => {
    const set = project(
      [issue({ key: 'X-1', summary: 'Alone', description: doc(p('')) })],
      FIXTURE_EXTRACTORS,
    );
    expect(set.passages.map((one) => one.locator)).toEqual(['summary']);
  });
});
