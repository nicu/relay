// The Timesheet tour: week, month and day, logging time, drafts from
// generating to accepting (a video), days off and their setting, then the
// views again in the light theme.

import { isoDate } from '../../../shared/calendar';
import type { Driver } from '../driver';

export async function timesheetTour(d: Driver) {
  const today = isoDate(new Date());
  await d.run('app.setTheme', { theme: 'graphite' });
  await d.run('nav.timesheet');
  await d.run('week.showWeek');
  await d.run('week.today');
  await d.wait(1200);
  await d.shot('01-week');

  await d.run('week.showMonth');
  await d.wait(800);
  await d.shot('02-month');

  // Back to the vacation's week, two weeks ago: its days shaded red.
  await d.run('week.showWeek');
  await d.run('week.previous');
  await d.run('week.previous');
  await d.wait(800);
  await d.shot('03-week-vacation');
  await d.run('week.today');

  await d.run('week.showDay');
  await d.wait(800);
  await d.shot('04-day');
  await d.run('week.showWeek');

  await d.run('worklog.log', { key: 'NW-118' });
  await d.wait(900);
  await d.shot('05-log-time');
  await d.key('Escape');
  await d.wait(400);

  // Drafts: generated for the month, reviewed on the week, accepted.
  await d.video('06-drafts', async () => {
    await d.run('week.showMonth');
    await d.wait(1500);
    await d.run('timesheet.generate', { month: today });
    await d.wait(2500);
    await d.shot('07-month-drafts');
    await d.run('week.showWeek');
    await d.wait(1500);
    await d.focus('[role="listbox"]');
    await d.key('Right');
    await d.wait(1500);
    await d.shot('08-draft-why');
    await d.run('timesheet.acceptAllDrafts');
    await d.wait(2500);
  });
  await d.shot('09-week-accepted');

  await d.run('settings.open', {
    section: 'general',
    row: 'general.calendarFeed',
  });
  await d.wait(1200);
  await d.shot('10-settings-feed');
  await d.run('settings.close');
  await d.wait(400);

  // The light theme.
  await d.run('app.setTheme', { theme: 'paper' });
  await d.run('week.showMonth');
  await d.wait(1000);
  await d.shot('11-month-paper');
  await d.run('week.showWeek');
  await d.wait(800);
  await d.shot('12-week-paper');
  await d.run('app.setTheme', { theme: 'system' });
}
