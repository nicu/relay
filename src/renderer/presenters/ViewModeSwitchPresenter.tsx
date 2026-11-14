import { Segmented, type SegmentedOption } from '../primitives';

export type IssuesViewMode =
  | 'list'
  | 'board'
  | 'timeline'
  | 'calendar'
  | 'bugs';

const MODES: SegmentedOption<IssuesViewMode>[] = [
  { value: 'list', icon: 'list', label: 'List' },
  { value: 'board', icon: 'board', label: 'Board' },
  { value: 'timeline', icon: 'timeline', label: 'Timeline' },
  { value: 'calendar', icon: 'calendar', label: 'Calendar' },
  { value: 'bugs', icon: 'type-bug', label: 'Bugs' },
];

/**
 * The list / board switch at the end of a view's header (My work, an
 * epic's page, which adds its timeline): the one way issue views change
 * layout.
 */
export function ViewModeSwitchPresenter({
  mode,
  timeline,
  calendar,
  bugs,
  onChange,
}: {
  mode: IssuesViewMode;
  /** Offer the timeline too (an epic's page). */
  timeline?: boolean;
  /** Offer the calendar too (My work, a project's page). */
  calendar?: boolean;
  /** Offer the Bugs view too (a project's page). */
  bugs?: boolean;
  onChange: (mode: IssuesViewMode) => void;
}) {
  return (
    <Segmented
      testId="view-mode-switch"
      options={MODES.filter(
        (option) =>
          (option.value !== 'timeline' || timeline) &&
          (option.value !== 'calendar' || calendar) &&
          (option.value !== 'bugs' || bugs),
      )}
      value={mode}
      label="Layout"
      onChange={onChange}
    />
  );
}
