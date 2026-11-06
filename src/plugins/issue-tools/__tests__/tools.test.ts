import { describe, expect, it } from 'vitest';
import {
  ageFields,
  daysText,
  markdownList,
  rowBadges,
  withLabel,
} from '../tools';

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
