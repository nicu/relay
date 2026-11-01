// The rule form's small shapes: the All / Any switch, a group's name, When's
// days.

import { DAY_NAMES } from '../../shared/calendar';
import type { Match } from '../../shared/rules/model';
import type { SegmentedOption } from '../primitives';

export const MATCH_OPTIONS: SegmentedOption<Match>[] = [
  { value: 'all', label: 'All' },
  { value: 'any', label: 'Any' },
];

export const groupMatchLabel = (match: Match) =>
  match === 'any' ? 'Any of' : 'All of';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** A weekday's chip on a summary rule (0 = Sunday). */
export interface WhenDayView {
  day: number;
  letter: string;
  name: string;
  selected: boolean;
}

/** Every weekday's chip, those the summary runs on selected. */
export const whenDays = (days: readonly number[]): WhenDayView[] =>
  DAY_LETTERS.map((letter, day) => ({
    day,
    letter,
    name: DAY_NAMES[day],
    selected: days.includes(day),
  }));
