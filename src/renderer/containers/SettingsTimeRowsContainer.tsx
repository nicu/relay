import { toggledDay, toggledWorkingDay } from '../../shared/settings-rows';
import { runCommand } from '../hooks/useCommands';
import { setPref } from '../hooks/settingsCommands';
import { useStore } from '../hooks/useStore';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsDaysPresenter } from '../presenters/SettingsDaysPresenter';
import { SettingsQuietHoursPresenter } from '../presenters/SettingsQuietHoursPresenter';
import { SettingsRowPresenter } from '../presenters/SettingsRowPresenter';
import { SettingsSchedulePresenter } from '../presenters/SettingsSchedulePresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { SettingsTimeRangePresenter } from '../presenters/SettingsTimeRangePresenter';
import { SettingsBlock } from '../primitives';
import {
  feedStatusLine,
  weekDayChips,
  type SettingsRowOf,
} from '../view-models/settingsPage';
import { SettingsDaysOffContainer } from './SettingsDaysOffContainer';
import { SettingsSecretContainer } from './SettingsSecretContainer';

/** The working hours. */
export function SettingsTimeRangeRowContainer(
  props: SettingsRowOf<'time-range'>,
) {
  const { row, prefs } = props;
  return (
    <SettingsRowPresenter {...props}>
      <SettingsTimeRangePresenter
        label={row.label}
        start={prefs.workingHours.start}
        end={prefs.workingHours.end}
        onChange={(range) => {
          if (range.start && range.end) void setPref('workingHours', range);
        }}
      />
    </SettingsRowPresenter>
  );
}

/** The working days, in the week's order. */
export function SettingsWeekdaysRowContainer(props: SettingsRowOf<'weekdays'>) {
  const { row, prefs, weekStartsOn } = props;
  const worked = prefs.workingDays;
  return (
    <SettingsRowPresenter {...props}>
      <SettingsDaysPresenter
        label={row.label}
        days={weekDayChips(weekStartsOn, worked)}
        onDay={(day) => {
          const next = toggledWorkingDay(worked, day);
          if (next) void setPref('workingDays', next);
        }}
      />
    </SettingsRowPresenter>
  );
}

/** Days off, as an editor of its own. */
export function SettingsDaysOffRowContainer({
  row,
  prefs,
  now,
  flash,
}: SettingsRowOf<'days-off'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsDaysOffContainer daysOff={prefs.daysOff} now={now} />
    </SettingsBlock>
  );
}

/** The calendar feed: its address, or how reading it went. */
export function SettingsCalendarFeedRowContainer(
  props: SettingsRowOf<'calendar-feed'>,
) {
  const { row, control, now } = props;
  const feed = useStore('calendar.feed');
  if (control.part === 'url') {
    return (
      <SettingsRowPresenter {...props}>
        <SettingsSecretContainer
          label={row.label}
          stored={feed.connected}
          save={(url) => void runCommand('calendar.setFeedUrl', { url })}
        />
      </SettingsRowPresenter>
    );
  }
  const line = feedStatusLine(feed, now);
  return (
    <SettingsRowPresenter {...props}>
      <SettingsStatusPresenter tone={line.tone} text={line.text} />
      {feed.connected && (
        <SettingsActionsPresenter
          actions={[
            {
              label: 'Refresh',
              onClick: () => void runCommand('calendar.refreshFeed', undefined),
            },
          ]}
        />
      )}
    </SettingsRowPresenter>
  );
}

/** Quiet hours. */
export function SettingsQuietHoursRowContainer(
  props: SettingsRowOf<'quiet-hours'>,
) {
  return (
    <SettingsRowPresenter {...props}>
      <SettingsQuietHoursPresenter
        value={props.prefs.quietHours}
        onChange={(value) => {
          if (value.start && value.end) void setPref('quietHours', value);
        }}
      />
    </SettingsRowPresenter>
  );
}

/** The digest's days and time. */
export function SettingsScheduleRowContainer(props: SettingsRowOf<'schedule'>) {
  const { row, prefs, weekStartsOn } = props;
  const digest = prefs.digest;
  return (
    <SettingsRowPresenter {...props}>
      <SettingsSchedulePresenter
        label={row.label}
        enabled={digest.enabled}
        days={weekDayChips(weekStartsOn, digest.days)}
        at={digest.at}
        onToggle={(enabled) => void setPref('digest', { ...digest, enabled })}
        onDay={(day) =>
          void setPref('digest', {
            ...digest,
            days: toggledDay(digest.days, day),
          })
        }
        onTime={(at) => {
          if (at) void setPref('digest', { ...digest, at });
        }}
      />
    </SettingsRowPresenter>
  );
}
