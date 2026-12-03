import {
  addDays,
  monthDays,
  rangeDaysOn,
  weekDaysOn,
} from '../../shared/calendar';
import { timeTotals } from '../../shared/timesheet';
import { weekTitle } from '../../shared/week-view';
import { useWorklogsInView } from '../data/useWorklogs';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useLiveWorklogDrafts } from '../hooks/useLiveWorklogDrafts';
import { useWeekCursor } from '../hooks/useWeekCursor';
import { SummaryPanelLayout } from '../layouts/SummaryPanelLayout';
import { TimeTotalsPresenter } from '../presenters/TimeTotalsPresenter';
import { Icon } from '../primitives';
import { timeTotalsView } from '../view-models/timeTotals';
import { PagePanelContainer } from './PagePanelContainer';

/**
 * The Timesheet's rail (its toggle and ⌘I hide and show it): the time of the month it shows (its
 * working days less the days off, logged and drafted by epic against the
 * hours owed), the week's or day's first when it shows one. Space peeks at the selected entry's issue
 * over it (`TimesheetPeekReasonContainer`).
 */
export function WeekPanelContainer() {
  const [{ range, date }] = useWeekCursor();
  const prefs = useCalendarPrefs();
  const { weekStartsOn, workingDays, dayHours } = prefs;

  // The month's grid (its weeks, as the month view reads them), and the
  // range's, whichever is shown: the same reads the page makes.
  const month = useWorklogsInView('month', date, weekStartsOn, workingDays);
  const monthSpan = rangeDaysOn('month', date, weekStartsOn);
  const monthDrafts =
    useLiveWorklogDrafts(monthSpan[0], addDays(monthSpan.at(-1)!, 1)).data ??
    [];
  const shown = useWorklogsInView(range, date, weekStartsOn, workingDays);
  const span = rangeDaysOn(range, date, weekStartsOn);
  const shownDrafts =
    useLiveWorklogDrafts(span[0], addDays(span.at(-1)!, 1)).data ?? [];

  const totalsOf = (
    days: readonly string[],
    logged: typeof month.all,
    drafts: typeof monthDrafts,
  ) =>
    timeTotals({
      days,
      calendar: prefs,
      dayHours,
      logged,
      drafts,
    });
  const monthTotals = totalsOf(monthDays(date), month.all, monthDrafts);
  const rangeDays = range === 'week' ? weekDaysOn(date, weekStartsOn) : [date];

  return (
    <PagePanelContainer
      page={{
        label: 'Time',
        lead: <Icon name="clock" size="sm" />,
        body: (
          <SummaryPanelLayout>
            {range !== 'month' && (
              <TimeTotalsPresenter
                span="range"
                title={weekTitle(range, date, weekStartsOn)}
                view={timeTotalsView(
                  totalsOf(rangeDays, shown.all, shownDrafts),
                )}
              />
            )}
            <TimeTotalsPresenter
              span="month"
              title={weekTitle('month', date, weekStartsOn)}
              view={timeTotalsView(monthTotals, { withDays: true })}
            />
          </SummaryPanelLayout>
        ),
      }}
    />
  );
}
