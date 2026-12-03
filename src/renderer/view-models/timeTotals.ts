// The Timesheet's side panel: a span's time (its week or day, its month)
// as it's drawn: the figure, the bar by epic (drafts striped), its legend
// and where the time went.

import { formatDuration, plural } from '../../shared/format';
import type { TimeTotals } from '../../shared/timesheet';
import { epicTone, type EpicTone } from '../../shared/workflow';

export interface TimeBarSegment {
  key: string;
  tone: EpicTone | 'none';
  fraction: number;
  hatched?: boolean;
}

export interface TimeEpicRow {
  key: string;
  name: string;
  tone: EpicTone | 'none';
  logged: string;
  /** `+ 6h` while it has drafts. */
  drafted?: string;
}

export interface TimeTotalsView {
  /** What's logged, large: `8h`. */
  figure: string;
  /** Beside it: `logged · 24h with drafts · of 40h`. */
  note: string;
  segments: TimeBarSegment[];
  /** The bar read out, for a screen reader. */
  label: string;
  /** Under the bar: `Logged 8h`, `Drafts 16h · 7` (while there are some), `Left 16h` or `Over 2h`. */
  legend: { logged: string; drafts?: string; rest?: string };
  /** The working days, less the days off (a month's): `21 · 2 days off`. */
  workdays?: string;
  epics: TimeEpicRow[];
}

/** A span's time, nothing shown as `0s`. */
const time = (seconds: number) =>
  seconds > 0 ? formatDuration(seconds) : '0h';

/**
 * The view of a span's `TimeTotals`: logged and drafted against its target,
 * on a bar as long as the target or the total, whichever is more; each epic
 * its colour, logged solid, then the drafts striped in the same order.
 * `withDays`: its working days too (the month's).
 */
export function timeTotalsView(
  totals: TimeTotals,
  { withDays = false }: { withDays?: boolean } = {},
): TimeTotalsView {
  const scale = Math.max(totals.target, totals.total, 1);
  const toneOf = (key: string) => (key ? epicTone(key) : ('none' as const));
  const share = (seconds: number) => seconds / scale;
  const segments: TimeBarSegment[] = [
    ...totals.epics
      .filter((epic) => epic.logged > 0)
      .map((epic) => ({
        key: `logged:${epic.key}`,
        tone: toneOf(epic.key),
        fraction: share(epic.logged),
      })),
    ...totals.epics
      .filter((epic) => epic.drafted > 0)
      .map((epic) => ({
        key: `drafted:${epic.key}`,
        tone: toneOf(epic.key),
        fraction: share(epic.drafted),
        hatched: true,
      })),
  ];
  const rest = totals.target - totals.total;
  const drafts = totals.drafts > 0;
  const days = totals.workdays - totals.daysOff;
  return {
    figure: time(totals.logged),
    note: [
      'logged',
      drafts ? `${time(totals.total)} with drafts` : '',
      `of ${time(totals.target)}`,
    ]
      .filter(Boolean)
      .join(' · '),
    segments,
    label: `${time(totals.logged)} logged${drafts ? `, ${time(totals.drafted)} in drafts` : ''}, of ${time(totals.target)}`,
    legend: {
      logged: `Logged ${time(totals.logged)}`,
      ...(drafts
        ? { drafts: `Drafts ${time(totals.drafted)} · ${totals.drafts}` }
        : {}),
      ...(rest > 0
        ? { rest: `Left ${time(rest)}` }
        : rest < 0
          ? { rest: `Over ${time(-rest)}` }
          : {}),
    },
    ...(withDays
      ? {
          workdays:
            totals.daysOff > 0
              ? `${days} · ${plural(totals.daysOff, 'day')} off`
              : `${days}`,
        }
      : {}),
    epics: totals.epics.map((epic) => ({
      key: epic.key || 'none',
      name: epic.name || 'No epic',
      tone: toneOf(epic.key),
      logged: time(epic.logged),
      ...(epic.drafted > 0 ? { drafted: `+ ${time(epic.drafted)}` } : {}),
    })),
  };
}
