import { describe, expect, it } from 'vitest';
import { MockEpicChild } from '../../test/mocks/issue-models.mock';
import { MockIssueStatus } from '../../test/mocks/models.mock';
import { epicTimeline } from '../epic-timeline';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 10, 6, 12);
type Category = 'new' | 'indeterminate' | 'done';
const status = (name: string, category: Category) =>
  MockIssueStatus({ name, category });
const issue = (
  key: string,
  name: string,
  category: Category = 'indeterminate',
) =>
  MockEpicChild({
    key,
    status: status(name, category),
    createdAt: now - 20 * DAY,
    updatedAt: now - 2 * DAY,
  });
const timeline = (children: ReturnType<typeof MockEpicChild>[]) =>
  epicTimeline(children, { now, weekStartsOn: 1 });

describe('epicTimeline', () => {
  it('counts an issue closed without a resolution as done when last updated', () => {
    const closed = MockEpicChild({
      key: 'A-1',
      status: status('Closed', 'done'),
      createdAt: now - 20 * DAY,
      updatedAt: now - 2 * DAY,
      resolvedAt: undefined,
    });
    const open = issue('A-2', 'Open', 'new');
    const result = timeline([closed, open]);
    expect(result.doneNow).toBe(1);
    // Not done a week before it was closed.
    const before = result.stops.find(
      (stop) => Date.parse(stop.day) < now - 3 * DAY,
    );
    expect(before?.done).toBe(0);
  });

  it('keeps the resolution date when Jira has one', () => {
    const resolved = MockEpicChild({
      key: 'A-1',
      status: status('Done', 'done'),
      createdAt: now - 20 * DAY,
      updatedAt: now - DAY,
      resolvedAt: now - 15 * DAY,
    });
    const result = timeline([resolved]);
    expect(
      result.stops.filter((stop) => stop.done === 1).length,
    ).toBeGreaterThan(1);
  });

  it('gives what is in progress now', () => {
    const result = timeline([
      issue('A-1', 'Code Review'),
      issue('A-2', 'Construction'),
      issue('A-3', 'Open', 'new'),
    ]);
    expect(result.inProgressNow).toBe(1);
  });
});
