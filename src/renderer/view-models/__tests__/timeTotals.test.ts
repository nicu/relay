import { describe, expect, it } from 'vitest';
import type { TimeTotals } from '../../../shared/timesheet';
import { epicTone } from '../../../shared/workflow';
import { timeTotalsView } from '../timeTotals';

const HOUR = 3600;
// A week: 8h logged, 16h drafted, of 40h.
const totals = (over: Partial<TimeTotals> = {}): TimeTotals => ({
  workdays: 5,
  daysOff: 0,
  target: 40 * HOUR,
  logged: 8 * HOUR,
  drafted: 16 * HOUR,
  drafts: 7,
  total: 24 * HOUR,
  epics: [
    {
      key: 'NW-1',
      name: 'Order tracking',
      logged: 4 * HOUR,
      drafted: 6 * HOUR,
    },
    {
      key: 'NW-2',
      name: 'Supplier portal',
      logged: 4 * HOUR,
      drafted: 8 * HOUR,
    },
    { key: '', name: '', logged: 0, drafted: 2 * HOUR },
  ],
  ...over,
});

describe('timeTotalsView', () => {
  it('reads logged, then with drafts, against the hours owed', () => {
    const view = timeTotalsView(totals());
    expect(view.figure).toBe('8h');
    expect(view.note).toBe('logged · 24h with drafts · of 40h');
    expect(view.legend).toEqual({
      logged: 'Logged 8h',
      drafts: 'Drafts 16h · 7',
      rest: 'Left 16h',
    });
    expect(view.workdays).toBeUndefined();
  });

  it('draws each epic’s logged time solid, then its drafts striped, on the target’s scale', () => {
    const { segments } = timeTotalsView(totals());
    expect(segments).toEqual([
      { key: 'logged:NW-1', tone: epicTone('NW-1'), fraction: 0.1 },
      { key: 'logged:NW-2', tone: epicTone('NW-2'), fraction: 0.1 },
      {
        key: 'drafted:NW-1',
        tone: epicTone('NW-1'),
        fraction: 0.15,
        hatched: true,
      },
      {
        key: 'drafted:NW-2',
        tone: epicTone('NW-2'),
        fraction: 0.2,
        hatched: true,
      },
      { key: 'drafted:', tone: 'none', fraction: 0.05, hatched: true },
    ]);
  });

  it('lists the epics with their drafts as a plus, no epic last as No epic', () => {
    const { epics } = timeTotalsView(totals());
    expect(epics.map((e) => [e.name, e.logged, e.drafted])).toEqual([
      ['Order tracking', '4h', '+ 6h'],
      ['Supplier portal', '4h', '+ 8h'],
      ['No epic', '0h', '+ 2h'],
    ]);
  });

  it('says what’s over, not left; no drafts, no drafts in the words', () => {
    const view = timeTotalsView(
      totals({
        logged: 42 * HOUR,
        drafted: 0,
        drafts: 0,
        total: 42 * HOUR,
        epics: [
          {
            key: 'NW-1',
            name: 'Order tracking',
            logged: 42 * HOUR,
            drafted: 0,
          },
        ],
      }),
    );
    expect(view.note).toBe('logged · of 40h');
    expect(view.legend).toEqual({ logged: 'Logged 42h', rest: 'Over 2h' });
    // Longer than the target: the bar is the total's.
    expect(view.segments[0].fraction).toBe(1);
  });

  it('gives a month its working days, less the days off', () => {
    const view = timeTotalsView(totals({ workdays: 23, daysOff: 2 }), {
      withDays: true,
    });
    expect(view.workdays).toBe('21 · 2 days off');
  });
});
