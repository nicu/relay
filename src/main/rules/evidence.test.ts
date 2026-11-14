// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BUILT_IN_RULES } from '../../shared/rules/builtins';
import type { Rule } from '../../shared/rules/model';
import { evaluate } from './evaluate';
import type { IssueFacts } from './facts';

// The git rule conditions (release readiness): each holds only on the
// evidence its fact carries, so without git nothing reaches Inbox.

const NOW = Date.parse('2026-11-14T12:00:00Z');
const CTX = {
  me: 'me',
  now: NOW,
  work: {
    calendar: { workingDays: [1, 2, 3, 4, 5], daysOff: [] },
    hoursPerDay: 8,
  },
};

const facts = (over: Partial<IssueFacts> = {}): IssueFacts => ({
  key: 'NW-210',
  summary: 'Carrier webhook retries',
  projectKey: 'NW',
  status: { id: '3', name: 'In Progress', category: 'indeterminate' },
  issueType: 'Story',
  assigneeId: 'me',
  watching: false,
  labels: [],
  fixVersions: ['4.3'],
  components: [],
  updatedAt: NOW,
  testInstructions: 'unknown',
  ...over,
});

const builtIn = (id: string) =>
  ({
    ...BUILT_IN_RULES.find((rule) => rule.builtIn === id)!,
    enabled: true,
  }) as Rule;

const matches = (rule: Rule, issue: IssueFacts) =>
  evaluate(rule, { kind: 'issue', issue }, CTX).matched;

describe('the git rule conditions', () => {
  it('ship as built-ins, turned off', () => {
    for (const id of ['releaseAtRisk', 'mergedNotMoved', 'doneNotMerged'])
      expect(BUILT_IN_RULES.find((rule) => rule.builtIn === id)?.enabled).toBe(
        false,
      );
  });

  it('Merged, not moved holds on its evidence, and says it', () => {
    const rule = builtIn('mergedNotMoved');
    expect(matches(rule, facts())).toBe(false);
    const merged = facts({
      evidence: {
        mergedNotMoved: {
          text: 'Branch nw-210-carrier-retries merged to main in northwind · still In Progress',
        },
      },
    });
    expect(matches(rule, merged)).toBe(true);
    const { trace } = evaluate(rule, { kind: 'issue', issue: merged }, CTX);
    expect(trace[0].seen).toContain('nw-210-carrier-retries');
  });

  it('Done, not merged holds on its evidence only', () => {
    const rule = builtIn('doneNotMerged');
    expect(matches(rule, facts())).toBe(false);
    expect(
      matches(
        rule,
        facts({
          evidence: { doneNotMerged: { text: 'Done, but its commit…' } },
        }),
      ),
    ).toBe(true);
  });

  it('Release at risk holds within its working days', () => {
    const rule = builtIn('releaseAtRisk');
    const at = (daysLeft: number) =>
      facts({
        assigneeId: 'me',
        evidence: {
          release: { name: '4.2', daysLeft, evidence: { text: 'Still open' } },
        },
      });
    expect(matches(rule, at(3))).toBe(true);
    expect(matches(rule, at(8))).toBe(false);
    expect(matches(rule, facts())).toBe(false);
  });
});
