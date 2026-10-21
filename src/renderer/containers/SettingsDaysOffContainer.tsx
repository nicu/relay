import { useState } from 'react';
import {
  DAY_MS,
  isoDate,
  normalizeDaysOff,
  parseIsoDate,
  type DayOff,
} from '../../shared/calendar';
import { formatDay, plural } from '../../shared/format';
import { runCommand } from '../hooks/useCommands';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsListPresenter } from '../presenters/SettingsListPresenter';
import { SettingsTimeRangePresenter } from '../presenters/SettingsTimeRangePresenter';

const save = (daysOff: DayOff[]) =>
  runCommand('settings.set', {
    key: 'daysOff',
    value: normalizeDaysOff(daysOff),
  });

/** `Mon, 22 Dec 2025`, or `Mon, 22 Dec 2025 – Fri, 2 Jan 2026`. */
const rangeText = (off: DayOff) =>
  off.start === off.end
    ? formatDay(parseIsoDate(off.start), { year: true })
    : `${formatDay(parseIsoDate(off.start), { year: true })} – ${formatDay(parseIsoDate(off.end), { year: true })}`;

/** Calendar days in a range, both ends counted. */
const length = (off: DayOff) =>
  Math.round(
    (parseIsoDate(off.end).getTime() - parseIsoDate(off.start).getTime()) /
      DAY_MS,
  ) + 1;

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
    void save([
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
        name: rangeText(off),
        meta: [plural(length(off), 'day'), off.end < today ? 'past' : '']
          .filter(Boolean)
          .join(' · '),
        actions: [
          {
            label: 'Remove',
            danger: true,
            onClick: () => void save(daysOff.filter((other) => other !== off)),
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
