import { useState } from 'react';
import { dayOffLength, isoDate, type DayOff } from '../../shared/calendar';
import { formatDayOff, plural } from '../../shared/format';
import { setDaysOff } from '../hooks/settingsCommands';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsListPresenter } from '../presenters/SettingsListPresenter';
import { SettingsTimeRangePresenter } from '../presenters/SettingsTimeRangePresenter';

/**
 * Days off (preference `daysOff`): one row per day or range with Remove;
 * Add days off… shows a start–end pair of dates (one day: the same date
 * twice, or only the start), then Add or Cancel.
 */
export function SettingsDaysOffContainer({
  daysOff,
  now,
}: {
  daysOff: DayOff[];
  now: number;
}) {
  const [draft, setDraft] = useState<DayOff | null>(null);
  const today = isoDate(new Date(now));

  const add = () => {
    if (!draft?.start) return;
    void setDaysOff([
      ...daysOff,
      { start: draft.start, end: draft.end || draft.start },
    ]);
    setDraft(null);
  };

  return (
    <SettingsListPresenter
      empty="No days off yet."
      items={daysOff.map((off) => ({
        id: `${off.start}/${off.end}`,
        name: formatDayOff(off),
        meta: [plural(dayOffLength(off), 'day'), off.end < today ? 'past' : '']
          .filter(Boolean)
          .join(' · '),
        actions: [
          {
            label: 'Remove',
            danger: true,
            onClick: () =>
              void setDaysOff(daysOff.filter((other) => other !== off)),
          },
        ],
      }))}
      add={{
        label: 'Add days off…',
        onClick: () => setDraft({ start: today, end: today }),
      }}
      adding={
        draft && (
          <>
            <SettingsTimeRangePresenter
              label="Days off"
              variant="date"
              start={draft.start}
              end={draft.end}
              onChange={(range) =>
                setDraft({
                  start: range.start,
                  // A start past the end moves the end along.
                  end:
                    range.end && range.end < range.start
                      ? range.start
                      : range.end,
                })
              }
            />
            <SettingsActionsPresenter
              actions={[
                { label: 'Add', onClick: add },
                { label: 'Cancel', onClick: () => setDraft(null) },
              ]}
            />
          </>
        )
      }
    />
  );
}
