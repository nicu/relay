import { describe, expect, it } from 'vitest';
import {
  argsLine,
  callLabel,
  callOutput,
  callResult,
  fieldTarget,
  skillReadsCode,
  sameOrigin,
  scopeTitle,
  stepLimit,
  stoppedTurn,
  titleFrom,
  turnSteps,
  withoutCode,
  writesTo,
} from './assistant-turns';
import { MockMessage, MockTurn } from '../test/conversations';
import type { Skill } from './skills';
import { MockSkill } from '../test/mocks/src/shared/skills.mock';

describe('a chat’s title', () => {
  it('is the first words, flat and cut', () => {
    expect(titleFrom('  a\n  b ')).toBe('a b');
    expect(titleFrom('x'.repeat(61))).toBe(`${'x'.repeat(60)}…`);
  });

  it('comes from the scope', () => {
    expect(scopeTitle(undefined)).toBe('New conversation');
    expect(scopeTitle({ kind: 'issues', keys: ['A-1', 'A-2'] })).toBe(
      'A-1 and A-2',
    );
    expect(scopeTitle({ kind: 'jql', jql: 'x'.repeat(80) })).toMatch(/…$/);
    expect(scopeTitle({ kind: 'myWork', since: 'week' })).toBe(
      'My work · This week',
    );
    expect(scopeTitle({ kind: 'epic', key: 'A-1' })).toBe('Epic A-1');
  });
});

describe('what writes to a field', () => {
  const field = {
    kind: 'field',
    fieldId: 'customfield_1',
    fieldName: 'Notes',
  } as const;

  it('matches the description or the field’s id', () => {
    expect(writesTo({ kind: 'description' }, 'description')).toBe(true);
    expect(writesTo(field, 'customfield_1')).toBe(true);
    expect(writesTo(field, 'customfield_2')).toBe(false);
    expect(writesTo({ kind: 'comment' }, 'description')).toBe(false);
  });

  it('finds the target on the issue’s fields', () => {
    const fields = [{ id: 'customfield_1', name: 'Notes' }] as const;
    expect(fieldTarget('description', [])).toEqual({ kind: 'description' });
    expect(fieldTarget('customfield_1', fields)).toEqual(field);
    expect(fieldTarget('customfield_2', fields)).toBeNull();
  });
});

describe('reading code', () => {
  it('holds for a skill that reads it or needs it', () => {
    const skill = (more: Partial<Skill>) => MockSkill({ reads: [], ...more });
    expect(skillReadsCode(skill({ reads: ['code'] }))).toBe(true);
    expect(skillReadsCode(skill({ needsCode: true }))).toBe(true);
    expect(skillReadsCode(skill({ reads: ['issue'] }))).toBe(false);
  });

  it('knows an empty pick means without code', () => {
    expect(withoutCode([])).toBe(true);
    expect(withoutCode(['web'])).toBe(false);
    expect(withoutCode('auto')).toBe(false);
  });

  it('gives a skill the most steps, a question with no code the fewest', () => {
    expect(stepLimit(true, false)).toBe(12);
    expect(stepLimit(false, true)).toBe(8);
    expect(stepLimit(false, false)).toBe(5);
    // A browser flow (a booking) takes a call or two per step.
    expect(stepLimit(false, false, true)).toBe(30);
    expect(stepLimit(true, true, true)).toBe(30);
  });
});

describe('the same asker', () => {
  it('is the user, or one rule whichever way it asked', () => {
    const rule = (ruleId: string) => ({ kind: 'rule', ruleId }) as const;
    expect(sameOrigin({ kind: 'app' }, { kind: 'app' })).toBe(true);
    expect(sameOrigin(rule('a'), rule('a'))).toBe(true);
    expect(sameOrigin(rule('a'), rule('b'))).toBe(false);
    expect(sameOrigin({ kind: 'app' }, rule('a'))).toBe(false);
    expect(sameOrigin(rule('a'), { kind: 'schedule', ruleId: 'a' })).toBe(
      false,
    );
  });
});

describe('a turn in progress', () => {
  it('lists its steps but not its tool calls, the last one live', () => {
    const turn = MockTurn({
      steps: ['Reading the issue', 'Searching', 'Thinking'],
      calls: [{ id: 'k', name: 'search', label: 'Searching', input: {} }],
    });
    expect(turnSteps(turn)).toEqual({
      running: true,
      earlier: ['Reading the issue'],
      current: 'Running tools…',
    });
  });

  it('waits behind the turn before it', () => {
    expect(turnSteps(MockTurn({ state: 'queued', steps: ['x'] }))).toEqual({
      running: false,
      earlier: [],
      current: 'Waiting for the answer before it…',
    });
  });

  it('finds a turn stopped before it answered, not one answered since', () => {
    const turns = {
      t1: MockTurn({ state: 'cancelled', queuedAt: 10, endedAt: 20 }),
    };
    expect(stoppedTurn(turns, 'c1', [])?.id).toBe('t1');
    expect(
      stoppedTurn(turns, 'c1', [MockMessage({ createdAt: 30 })]),
    ).toBeNull();
    expect(stoppedTurn(turns, undefined, [])).toBeNull();
  });
});

describe('a tool call in words', () => {
  it('reads its input as one line', () => {
    expect(argsLine({ startedAt: '2026-10-23', keys: ['A', 'B'] })).toBe(
      'started at 2026-10-23 · keys 2 items',
    );
    expect(callLabel('read_file', { path: 'a.ts' })).toBe('read file · a.ts');
  });

  it('reads JSON as values and lists, anything else as text', () => {
    expect(
      callResult(
        JSON.stringify({ total: 1, issues: [{ key: 'A-1', summary: 'S' }] }),
      ),
    ).toEqual([
      { kind: 'fields', fields: [{ name: 'total', value: '1' }] },
      {
        kind: 'rows',
        title: 'issues',
        rows: [{ lead: 'A-1', text: 'S' }],
        more: 0,
      },
    ]);
    expect(callResult(JSON.stringify({ drafts: [] }))).toEqual([
      { kind: 'empty', text: 'No drafts' },
    ]);
    expect(callResult('plain')).toEqual([{ kind: 'text', text: 'plain' }]);
  });

  it('reads a screenshot as its picture, not its id and file', () => {
    const id = '0f8b2c1e-4a7d-4c3b-9e2f-1a2b3c4d5e6f';
    expect(
      callResult(
        JSON.stringify({
          tab: 'c1.7',
          capture: id,
          path: '/Users/x/captures/a.png',
          picture: 'For the model.',
        }),
      ),
    ).toEqual([
      { kind: 'capture', id },
      { kind: 'fields', fields: [{ name: 'tab', value: 'c1.7' }] },
    ]);
    // Not a capture's id: an ordinary field.
    expect(callResult(JSON.stringify({ capture: '../x' }))).toEqual([
      { kind: 'fields', fields: [{ name: 'capture', value: '../x' }] },
    ]);
  });

  it('reads a recording as its file and line, its failures as rows', () => {
    const id = '0f8b2c1e-4a7d-4c3b-9e2f-1a2b3c4d5e6f';
    const parts = callResult(
      JSON.stringify({
        tab: 'c1.7',
        capture: id,
        captureKind: 'recording',
        path: '/x.har',
        consolePath: '/x.console.json',
        requests: 34,
        failed: ['POST /api/book → 500 (812ms)'],
        console: { errors: 2, warnings: 0 },
      }),
    );
    expect(parts[0]).toEqual({
      kind: 'capture',
      id,
      recording: '34 requests · 1 failed · 2 errors',
    });
    expect(parts).toContainEqual(
      expect.objectContaining({ kind: 'rows', title: 'failed' }),
    );
  });

  it('reads a video as its file and line', () => {
    const id = '0f8b2c1e-4a7d-4c3b-9e2f-1a2b3c4d5e6f';
    expect(
      callResult(
        JSON.stringify({
          tab: 'c1.7',
          capture: id,
          captureKind: 'video',
          path: '/x.mp4',
          format: 'mp4',
          seconds: 42,
          width: 1280,
          height: 720,
          megabytes: 3.1,
        }),
      )[0],
    ).toEqual({ kind: 'capture', id, video: '0:42 · 1280×720 · 3.1 MB' });
  });

  it('cuts long output to its first lines', () => {
    const output = callOutput(
      Array.from({ length: 45 }, (_, i) => i).join('\n'),
    );
    expect(output.split('\n').at(-1)).toBe('… 5 more lines');
  });
});
