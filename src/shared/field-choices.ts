// What an issue's field menus offer and how a pick changes a field: no rows,
// no icons, so anything that changes a field makes the same choices.

import { addDays, parseIsoDate, startOfWeek, typedDay } from './calendar';
import type { IssueStatus } from './data/models';
import { formatDay } from './format';
import { columnOf, EPIC_COLUMNS, workflowColumns } from './workflow';

/** The story points offered without typing. */
export const POINTS = [1, 2, 3, 5, 8, 13];

/** The fields' placeholders: what each takes. */
export const POINTS_FIELD = 'Points, as a number';
export const LABELS_FIELD = 'Add a label';
export const DAY_FIELD = 'A day: 2026-11-14, +3, 2w';

/** Why an issue's moves aren't known (`issues.transitions` not `ready`). */
export function movesUnknown(state: 'waiting' | 'offline' | 'failed') {
  return state === 'waiting'
    ? 'Waiting for Jira to take the last change…'
    : state === 'offline'
      ? 'Offline: Jira says where it can move once connected'
      : 'Couldn’t ask Jira where it can move';
}

/** A heading of the status menu, and the moves under it. */
export interface StatusGroup {
  title: string;
  moves: IssueStatus[];
}

/**
 * Where it can move, grouped like the board's columns (Blocked split out) in
 * the project's workflow order; a column without a move is left out. `only`:
 * just those moves (a board drop's, into one column).
 */
export function statusGroups(
  moves: readonly IssueStatus[],
  only?: (to: IssueStatus) => boolean,
): StatusGroup[] {
  return workflowColumns(EPIC_COLUMNS).flatMap((column) => {
    const here = moves.filter(
      (to) =>
        (columnOf(to, EPIC_COLUMNS) ?? EPIC_COLUMNS[0]) === column &&
        (only?.(to) ?? true),
    );
    return here.length ? [{ title: column.title, moves: here }] : [];
  });
}

const NO_CHOICES = {
  priorities: {
    online: 'Couldn’t read the site’s priorities',
    offline: 'Priorities load once you’re online',
  },
  sprints: {
    online: 'No open sprints in this project',
    offline: 'Sprints load once you’re online',
  },
  versions: {
    online: 'No unreleased versions in this project',
    offline: 'Versions load once you’re online',
  },
};

/** What a menu says with nothing to pick: why, online or not. */
export function noChoices(of: keyof typeof NO_CHOICES, online: boolean) {
  return NO_CHOICES[of][online ? 'online' : 'offline'];
}

/** A sprint as the menu names it. */
export function sprintLabel(sprint: { name: string; active?: boolean }) {
  return sprint.active ? `${sprint.name} (active)` : sprint.name;
}

/** The ids of an issue's fix versions, for those the project still lists. */
export function versionIds(
  names: readonly string[],
  known: readonly { id: string; name: string }[],
) {
  return names.flatMap(
    (name) => known.find((version) => version.name === name)?.id ?? [],
  );
}

/** The ids with `id` taken out, or added at the end. */
export function toggledId(ids: readonly string[], id: string) {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
}

/** Points typed (a comma for the decimal point too), or null when they aren't. */
export function typedPoints(query: string) {
  const value = Number(query.replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** The labels typed that it hasn't, each once (Jira's labels have no spaces). */
export function typedLabels(query: string, current: readonly string[]) {
  return [...new Set(query.split(/[\s,]+/))].filter(
    (label) => label && !current.includes(label),
  );
}

/** A day to pick: what it's called, its date, and that date in words. */
export interface DayChoice {
  label: string;
  value: string;
  meta?: string;
  checked: boolean;
}

/** A day in words, with its year when it isn't this year's. */
const dayText = (value: string, today: string) =>
  formatDay(parseIsoDate(value), {
    year: value.slice(0, 4) !== today.slice(0, 4),
  });

function dayChoice(
  label: string,
  value: string,
  current: string | null | undefined,
  today: string,
): DayChoice {
  const text = dayText(value, today);
  return {
    label,
    value,
    meta: label === text ? undefined : text,
    checked: value === current,
  };
}

/** Today, tomorrow, next Monday, in two weeks. */
export function dayPicks(current: string | null | undefined, today: string) {
  return [
    dayChoice('Today', today, current, today),
    dayChoice('Tomorrow', addDays(today, 1), current, today),
    dayChoice('Next Monday', startOfWeek(addDays(today, 7)), current, today),
    dayChoice('In two weeks', addDays(today, 14), current, today),
  ];
}

/** A day set that none of the picks is: it leads the menu, checked. */
export function otherDay(
  picks: readonly DayChoice[],
  current: string | null | undefined,
  today: string,
) {
  return current && !picks.some((pick) => pick.checked)
    ? dayChoice(dayText(current, today), current, current, today)
    : null;
}

/** What's typed: the day it names (`+3`, `2w`, a date), then the picks it matches. */
export function foundDays(
  query: string,
  picks: readonly DayChoice[],
  current: string | null | undefined,
  today: string,
): DayChoice[] {
  const typed = typedDay(query, today);
  const matching = picks.filter((pick) =>
    pick.label.toLowerCase().includes(query.toLowerCase()),
  );
  if (!typed) return matching;
  const label = `Set to ${dayText(typed, today)}`;
  return [
    { ...dayChoice(label, typed, current, today), meta: typed },
    ...matching,
  ];
}

/** A person as a field shows them: `You` for you, `none` for nobody. */
export function personValue(
  who: { name: string; isMe: boolean } | null | undefined,
  none: string,
) {
  return who ? (who.isMe ? 'You' : who.name) : none;
}

/** Several values on one line, `None` for no values. */
export function listValue(values: readonly string[]) {
  return values.length > 0 ? values.join(', ') : 'None';
}

/** An issue's points as a field shows them. */
export function pointsValue(points: { value: number | null }) {
  return points.value === null ? 'None' : String(points.value);
}
