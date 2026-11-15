import { Segmented, type SegmentedOption } from '../primitives';

export type IssuesViewMode = 'list' | 'board' | 'timeline' | 'calendar';

const MODES: SegmentedOption<IssuesViewMode>[] = [
  { value: 'list', icon: 'list', label: 'List' },
  { value: 'board', icon: 'board', label: 'Board' },
  { value: 'timeline', icon: 'timeline', label: 'Timeline' },
  { value: 'calendar', icon: 'calendar', label: 'Calendar' },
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
  onChange,
}: {
  mode: IssuesViewMode;
  /** Offer the timeline too (an epic's page). */
  timeline?: boolean;
  /** Offer the calendar too (My work, a project's page). */
  calendar?: boolean;
  onChange: (mode: IssuesViewMode) => void;
}) {
  return (
    <Segmented
      testId="view-mode-switch"
      options={MODES.filter(
        (option) =>
          (option.value !== 'timeline' || timeline) &&
          (option.value !== 'calendar' || calendar),
      )}
      value={mode}
      label="Layout"
      onChange={onChange}
    />
  );
}
