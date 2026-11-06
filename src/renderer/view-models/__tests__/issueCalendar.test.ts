import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import {
  calendarDayGroups,
  itemsByKey,
  undatedCalendar,
} from '../issueCalendar';
import { toViewItem } from '../issueRow';

const now = new Date(2026, 10, 4, 12).getTime();

describe('itemsByKey', () => {
  it('finds each row of the view’s groups by its issue', () => {
    const one = toViewItem(MockIssue({ key: 'NW-1' }), now);
    const two = toViewItem(MockIssue({ key: 'NW-2' }), now);
    const items = itemsByKey([
      {
        id: 'a',
        title: 'A',
        marker: { kind: 'dot', tone: 'muted' },
        issues: [one],
      },
      {
        id: 'b',
        title: 'B',
        marker: { kind: 'dot', tone: 'muted' },
        issues: [two],
      },
    ]);
    expect(items.get('NW-2')).toBe(two);
    expect(items.size).toBe(2);
  });
});

describe('calendarDayGroups', () => {
  it('lists a day’s issues, a span’s too, as one group of rows', () => {
    const [group] = calendarDayGroups(
      [
        MockIssue({ key: 'NW-1', dueDate: '2026-11-04' }),
        MockIssue({
          key: 'NW-2',
          startDate: '2026-11-02',
          dueDate: '2026-11-05',
        }),
        MockIssue({ key: 'NW-3', dueDate: '2026-11-06' }),
      ],
      '2026-11-04',
      now,
    );
    expect(group.id).toBe('day:2026-11-04');
    expect(group.issues.map((item) => item.issueKey)).toEqual(['NW-1', 'NW-2']);
  });
});

describe('undatedCalendar', () => {
  it('names the date missing and where to pick another', () => {
    const message = undatedCalendar('start', 'November 2026');
    expect(message.title).toBe('No start dates here');
    expect(message.detail).toContain('November 2026 › Calendar By');
    expect(undatedCalendar('due', 'November 2026').title).toBe(
      'No due dates here',
    );
  });
});
