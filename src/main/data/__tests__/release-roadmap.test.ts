// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { toolHarness } from '../../mcp/__tests__/harness';

// A release's Timeline (docs/plans/releases.md): its issues, and the epics
// holding them, each with the release's issues alone.

describe('the release roadmap query', () => {
  it('rows each stored epic with its issues in the release; the rest count only in the burn-up', () => {
    const { addIssue, issues, queries } = toolHarness();
    addIssue('NW-1', { issue_type: 'Epic', summary: 'Supplier portal' });
    addIssue('NW-2', { epic_key: 'NW-1', epic_summary: 'Supplier portal' });
    addIssue('NW-3', { epic_key: 'NW-1', epic_summary: 'Supplier portal' });
    // In an epic the app hasn't stored, and in none.
    addIssue('PAY-4', { epic_key: 'PAY-9', epic_summary: 'Refunds' });
    addIssue('SHIP-5');
    for (const key of ['NW-2', 'PAY-4', 'SHIP-5'])
      issues.joinList('release:#4.2', key);

    const { children, epics } = queries.releaseRoadmap({
      release: 'v4.2.0',
    }).data;
    expect(children.map((child) => child.key).sort()).toEqual([
      'NW-2',
      'PAY-4',
      'SHIP-5',
    ]);
    expect(
      epics.map(({ epic, children }) => [
        epic.key,
        children.map((child) => child.key),
      ]),
    ).toEqual([['NW-1', ['NW-2']]]);
  });
});
