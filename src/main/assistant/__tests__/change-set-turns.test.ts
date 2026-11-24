// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  askWithText,
  CHANGE_SET_SCHEMA,
} from '../../../shared/change-sets/skill';
import { DEFAULT_SKILLS } from '../../../shared/skills';
import { answerSchema, BUILTIN_OPTIONS } from '../builtin/prompt';
import {
  changeSetTurnRequest,
  proposeFromAnswer,
  type ChangeSetQueries,
  type ProposeChanges,
} from '../change-set-turns';

// A skill whose result is a change set: what it asks, and its answer
// proposed for review.

const skill = DEFAULT_SKILLS.find((s) => s.id === 'possible-bugs')!;

const issue = (key: string, summary: string) => ({
  issue: { key, summary, status: { name: 'To Do' } },
});

const queries = {
  issueFields: ({ key }: { key: string }) => ({
    data:
      key === 'PAY-12'
        ? issue('PAY-12', 'Payments export')
        : key === 'PAY-7'
          ? issue('PAY-7', 'Export crashes')
          : null,
  }),
  searchIssues: () => ({
    data: {
      items: [
        { key: 'PAY-7', summary: 'Export crashes', status: { name: 'To Do' } },
      ],
      more: false,
    },
  }),
} as unknown as ChangeSetQueries;

const TEXT = 'The export crashes when the list is empty, says Ana.';
const request = askWithText('Possible bugs for PAY-12', TEXT);

describe('a change-set skill’s turn', () => {
  it('asks with the issues it may name and the selected text last', () => {
    const asked = changeSetTurnRequest(queries, skill, 'PAY-12', request);
    expect(asked).toContain('- PAY-12: Payments export (To Do)');
    expect(asked).toContain('- PAY-7: Export crashes (To Do)');
    expect(asked).toContain('New issues go in PAY.');
    expect(asked.endsWith(TEXT)).toBe(true);
  });

  it('proposes its answer, the issues it was shown in scope', () => {
    const calls: Parameters<ProposeChanges>[0][] = [];
    const propose: ProposeChanges = (params) => {
      calls.push(params);
      return { id: 'changes-1', count: 1, ops: [], rejected: [] };
    };
    const said = proposeFromAnswer(propose, queries, {
      skill,
      issueKey: 'PAY-12',
      conversationId: 'c1',
      requestMessage: request,
      answer:
        '```json\n{"ops":[{"kind":"comment","issue":"PAY-7","text":"Seen again","quote":"The export crashes"}]}\n```',
    });
    expect(said).toMatch(/^Proposed 1 change for review:/);
    expect(calls[0]).toMatchObject({
      source: { kind: 'skill', label: 'Possible bugs', issueKey: 'PAY-12' },
      sourceText: TEXT,
      scope: 'source',
      issues: ['PAY-12', 'PAY-7'],
    });
  });

  it('proposes nothing from an answer that isn’t JSON', () => {
    const said = proposeFromAnswer(
      () => {
        throw new Error('not called');
      },
      queries,
      {
        skill,
        issueKey: 'PAY-12',
        conversationId: 'c1',
        requestMessage: request,
        answer: 'I could not find any bugs.',
      },
    );
    expect(said).toMatch(/nothing was proposed/);
  });

  it('holds a Built-in model to the schema', () => {
    expect(answerSchema(undefined)).toBeUndefined();
    const schema = answerSchema({
      [BUILTIN_OPTIONS]: { jsonSchema: CHANGE_SET_SCHEMA },
    });
    expect(schema).toMatchObject({ type: 'object' });
  });
});
