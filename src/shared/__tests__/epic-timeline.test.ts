import { describe, expect, it } from 'vitest';
import { MockEpicChild } from '../../test/mocks/issue-models.mock';
import { MockIssueStatus } from '../../test/mocks/models.mock';
import type { StatusMove } from '../data/queries';
import {
  epicTimeline,
  reachedAt,
  statusLineChoices,
  type StatusLine,
} from '../epic-timeline';
import { statusOrder } from '../workflow';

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

describe('the status line', () => {
  const ids = {
    'To Do': '1',
    'In Progress': '2',
    'Code Review': '3',
    QA: '4',
    Done: '5',
  } as const;
  type Name = keyof typeof ids;
  const categoryOf = (name: Name): Category =>
    name === 'To Do' ? 'new' : name === 'Done' ? 'done' : 'indeterminate';
  const workflow = (Object.keys(ids) as Name[]).map((name) =>
    MockIssueStatus({ id: ids[name], name, category: categoryOf(name) }),
  );
  const statuses = [{ projectKey: 'A', statuses: workflow }];
  const child = (key: string, name: Name) =>
    MockEpicChild({
      key,
      projectKey: 'A',
      status: workflow.find((one) => one.name === name),
      points: undefined,
      createdAt: now - 20 * DAY,
      updatedAt: now - DAY,
      resolvedAt: name === 'Done' ? now - 5 * DAY : undefined,
    });
  const move = (daysAgo: number, from: Name, to: Name): StatusMove => ({
    at: now - daysAgo * DAY,
    fromId: ids[from],
    from,
    toId: ids[to],
    to,
  });
  const line = (
    history: Record<string, StatusMove[]>,
    status = 'code review',
  ): StatusLine => ({
    status,
    history,
    statuses,
    order: statusOrder(statuses),
  });

  it('counts an issue from when it reached the status, done or not', () => {
    const done = child('A-1', 'Done');
    const history = {
      'A-1': [
        move(15, 'To Do', 'In Progress'),
        move(10, 'In Progress', 'Code Review'),
        move(5, 'Code Review', 'Done'),
      ],
    };
    expect(reachedAt(done, line(history))).toBe(now - 10 * DAY);
  });

  it('counts one moved back only from its latest return', () => {
    const qa = child('A-1', 'QA');
    const history = {
      'A-1': [
        move(12, 'In Progress', 'Code Review'),
        move(8, 'Code Review', 'In Progress'),
        move(3, 'In Progress', 'QA'),
      ],
    };
    expect(reachedAt(qa, line(history))).toBe(now - 3 * DAY);
  });

  it('leaves out an issue short of the status', () => {
    expect(
      reachedAt(child('A-1', 'In Progress'), line({ 'A-1': [] })),
    ).toBeUndefined();
  });

  it('counts one made in the status from its creation', () => {
    expect(reachedAt(child('A-1', 'Code Review'), line({ 'A-1': [] }))).toBe(
      now - 20 * DAY,
    );
  });

  it('counts one whose changelog is not read yet from its last update', () => {
    expect(reachedAt(child('A-1', 'QA'), line({}))).toBe(now - DAY);
  });

  it('draws the line beside done, named as Jira writes the status', () => {
    const children = [
      child('A-1', 'Done'),
      child('A-2', 'Code Review'),
      child('A-3', 'To Do'),
    ];
    const history = {
      'A-1': [
        move(10, 'In Progress', 'Code Review'),
        move(5, 'Code Review', 'Done'),
      ],
      'A-2': [move(4, 'In Progress', 'Code Review')],
      'A-3': [],
    };
    const result = epicTimeline(children, {
      now,
      weekStartsOn: 1,
      line: line(history),
    });
    expect(result.reached?.status).toBe('Code Review');
    expect(result.reached?.now).toBe(2);
    expect(result.doneNow).toBe(1);
    const weekAgo = result.stops.find(
      (stop) =>
        Date.parse(stop.day) > now - 8 * DAY &&
        Date.parse(stop.day) < now - 4 * DAY,
    );
    expect(weekAgo?.reached).toBe(1);
  });

  it('draws no line for a status no project has', () => {
    const result = epicTimeline([child('A-1', 'QA')], {
      now,
      weekStartsOn: 1,
      line: line({}, 'staging'),
    });
    expect(result.reached).toBeUndefined();
  });

  it('offers the statuses before done, each name once', () => {
    expect(
      statusLineChoices([...workflow, ...workflow]).map((one) => one.name),
    ).toEqual(['To Do', 'In Progress', 'Code Review', 'QA']);
  });
});
