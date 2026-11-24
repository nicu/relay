// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { chatInstructions } from '../prompts';
import type { IssueContext } from '../protocol';

const issue = (key: string, summary: string): IssueContext => ({
  key,
  summary,
  type: 'Story',
  status: 'To Do',
  labels: [],
  components: [],
  description: `About ${key}`,
  comments: [],
  fields: [],
});

describe('instructions', () => {
  it('tell every chat how to read an issue it doesn’t hold', () => {
    for (const text of [
      chatInstructions({ scope: undefined, withCode: false }),
      chatInstructions({ scope: { kind: 'myWork' }, withCode: true }),
    ]) {
      expect(text).toContain('#PAY-12');
      expect(text).toContain('get_issue');
      expect(text).toContain('parent = PAY-12');
    }
  });

  it('give each tagged issue its own section, and say which turn is for which', () => {
    const text = chatInstructions({
      scope: undefined,
      withCode: false,
      tags: {
        issues: [issue('PAY-12', 'Login fails'), issue('PAY-14', 'Logout')],
        missing: ['OPS-3'],
        leftOut: ['PAY-1'],
        target: 'PAY-14',
      },
    });
    expect(text).toContain('# Issue PAY-12: Login fails');
    expect(text).toContain('# Issue PAY-14: Logout (this turn is for it)');
    expect(text).toContain('About PAY-12');
    expect(text).toMatch(/# Tagged, not in Relay\nOPS-3: .*get_issue/);
    expect(text).toMatch(/# Tagged earlier\nPAY-1: left out/);
    expect(text).toContain('is for PAY-14');
  });

  it('offer code tools only with a repository to read', () => {
    expect(chatInstructions({ scope: undefined, withCode: true })).toContain(
      'Code tools read',
    );
    expect(
      chatInstructions({ scope: undefined, withCode: false }),
    ).not.toContain('Code tools read');
  });

  it('help write a draft issue when the turn is for one', () => {
    const text = chatInstructions({
      scope: undefined,
      withCode: false,
      tags: {
        issues: [issue('D-1', 'New')],
        missing: [],
        leftOut: [],
        target: 'D-1',
      },
    });
    expect(text).toContain('is a draft');
  });
});
