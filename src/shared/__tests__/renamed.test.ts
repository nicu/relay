// The one table of renamed ids (src/shared/renamed.ts): an old id still
// reads as its new one, and an entry goes once two versions shipped after it.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RENAMED, RENAMED_PATTERNS, renamedId, renamedKeys } from '../renamed';

const version = (text: string) => text.split('.').map(Number);
const { version: current } = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../../package.json'), 'utf8'),
) as { version: string };

/** Versions shipped after `since`: patch steps within a minor, else many. */
const shippedSince = (since: string) => {
  const [major, minor, patch] = version(current);
  const [sMajor, sMinor, sPatch] = version(since);
  if (major !== sMajor || minor !== sMinor)
    return major > sMajor || minor > sMinor ? Infinity : -1;
  return patch - sPatch;
};

describe('renamed ids', () => {
  it('read as they are now, by pattern and by table', () => {
    expect(renamedId('command', 'assistant.runRecipe')).toBe(
      'assistant.runSkill',
    );
    expect(renamedId('command', 'rules.new')).toBe('automation.new');
    expect(renamedId('command', 'issues.copyKey')).toBe('issues.copyKey');
    // By pattern (recipes_ were skills_), then by the table (skills_list is
    // list_skills now).
    expect(renamedId('tool', 'recipes_list')).toBe('list_skills');
    expect(renamedId('tool', 'jql_search')).toBe('search_jira');
    expect(renamedId('page', 'week')).toBe('timesheet');
  });

  it('move an old key to its new name unless the new one is there', () => {
    expect(renamedKeys('preference', { mcpAllowJql: true })).toEqual({
      allowJiraSearch: true,
    });
    expect(
      renamedKeys('preference', { mcpAllowJql: true, allowJiraSearch: false }),
    ).toEqual({ allowJiraSearch: false });
  });

  it('go once two more versions shipped after the one that renamed them', () => {
    const due = [
      ...Object.entries(RENAMED).flatMap(([kind, table]) =>
        Object.entries(table)
          .filter(([, { since }]) => shippedSince(since) >= 2)
          .map(([from]) => `${kind} ${from}`),
      ),
      ...RENAMED_PATTERNS.filter(({ since }) => shippedSince(since) >= 2).map(
        ({ kind, from }) => `${kind} ${from}`,
      ),
    ];
    expect(due).toEqual([]);
  });
});
