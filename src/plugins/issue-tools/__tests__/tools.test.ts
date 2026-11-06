import { describe, expect, it } from 'vitest';
import {
  ageFields,
  boardView,
  daysText,
  followUpAsks,
  followUpComment,
  followUpErrors,
  markdownList,
  rowBadges,
  withLabel,
  withoutLabel,
} from '../tools';
import { pluginAsksOf } from '../../../shared/plugins/forms';
import { pluginViewOf } from '../../../shared/plugins/views';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 6, 12);
const issue = (key: string, ageDays: number, idleDays: number) => ({
  key,
  summary: `Summary of ${key}`,
  createdAt: NOW - ageDays * DAY,
  updatedAt: NOW - idleDays * DAY,
});

describe('Issue Tools', () => {
  it('says how old an issue is', () => {
    expect(ageFields(issue('ONE-1', 12, 0), NOW)).toEqual([
      { label: 'Created', value: '2026-10-25' },
      { label: 'Open for', value: '12 days' },
      { label: 'Last change', value: 'today' },
    ]);
    expect(daysText(1)).toBe('1 day');
  });

  it('badges a follow-up, else what hasn’t changed for the days given', () => {
    const labelled = (key: string, idle: number, labels: string[]) => ({
      ...issue(key, 30, idle),
      labels,
    });
    expect(
      rowBadges(
        [
          labelled('ONE-1', 20, []),
          labelled('ONE-2', 3, []),
          labelled('ONE-3', 14, []),
          labelled('ONE-4', 30, ['follow-up']),
          labelled('ONE-5', 0, ['follow-up']),
        ],
        { label: 'follow-up', now: NOW, staleDays: 14 },
      ),
    ).toEqual({
      'ONE-1': { text: 'Stale', tone: 'warn' },
      'ONE-3': { text: 'Stale', tone: 'warn' },
      'ONE-4': { text: 'Follow up', tone: 'info' },
      'ONE-5': { text: 'Follow up', tone: 'info' },
    });
  });

  it('adds the label once', () => {
    expect(withLabel(['api'], 'follow-up')).toEqual(['api', 'follow-up']);
    expect(withLabel(['follow-up'], 'follow-up')).toBeNull();
  });

  it('lists issues as Markdown', () => {
    expect(markdownList([issue('ONE-1', 1, 1), issue('ONE-2', 1, 1)])).toBe(
      '- [ONE-1] Summary of ONE-1\n- [ONE-2] Summary of ONE-2',
    );
  });
});

describe('Follow up…', () => {
  it('asks Relay’s dialog for every kind of field it has', () => {
    const asks = pluginAsksOf(followUpAsks('ONE-1', 'follow-up'));
    expect(asks?.title).toBe('Follow up on ONE-1');
    expect(asks?.fields.map((field) => field.type)).toEqual([
      'choice',
      'multiline',
      'date',
      'issue',
      'person',
      'toggle',
    ]);
  });

  it('refuses a due day in the past and a missing note', () => {
    expect(
      followUpErrors({ note: ' ', due: '2026-11-01' }, '2026-11-06'),
    ).toEqual({
      note: 'Say what’s needed.',
      due: 'Pick today or a later day.',
    });
    expect(followUpErrors({ note: 'Check', due: '' }, '2026-11-06')).toEqual(
      {},
    );
  });

  it('writes its comment from the answers', () => {
    expect(
      followUpComment({
        kind: 'review',
        note: 'Look at the copy',
        due: '2026-11-20',
        related: 'ONE-2',
      }),
    ).toBe('**Review:** Look at the copy\n\nDue 2026-11-20 · Related: ONE-2');
    expect(followUpComment({ note: 'Why?' })).toBe('**Question:** Why?');
  });

  it('removes the label only where it is', () => {
    expect(withoutLabel(['a', 'follow-up'], 'follow-up')).toEqual(['a']);
    expect(withoutLabel(['a'], 'follow-up')).toBeNull();
  });
});

describe('the Follow-ups view', () => {
  const board = (key: string, idle: number, labels: string[] = []) => ({
    ...issue(key, idle, idle),
    projectKey: key.split('-')[0]!,
    status: 'To Do',
    labels,
  });

  it('sorts your issues into sections, with a row per project', () => {
    const view = pluginViewOf(
      boardView(
        [
          board('ONE-1', 1, ['follow-up']),
          board('ONE-2', 20),
          board('TWO-1', 1),
        ],
        { label: 'follow-up', now: NOW, staleDays: 14, filter: 'assigned' },
      ),
    );
    expect(
      view.sections.map((s) => [s.title, s.rows.map((r) => r.title)]),
    ).toEqual([
      ['Follow up', ['Summary of ONE-1']],
      ['Stale', ['Summary of ONE-2']],
      ['Fresh', ['Summary of TWO-1']],
      ['Projects', ['ONE', 'TWO']],
    ]);
    const one = view.sections[3]!.rows[0]!;
    expect(one.subtitle).toBe('2 open · 1 stale');
    expect(one.actions).toMatchObject([
      { command: 'openCount', params: { project: 'ONE' }, key: 'c' },
      { command: 'followUp', params: { keys: ['ONE-2'] }, key: 't' },
    ]);
    expect(view.sections[3]!.rows[1]!.actions).toHaveLength(1);
    expect(view.filter?.value).toBe('assigned');
  });
});
