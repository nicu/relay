import { Icon, Segmented, type SegmentedOption } from '../primitives';

/** The Assistant's segment, always last. */
export const ASSISTANT_PANE = 'assistant';

/**
 * The side panel's one switch, inline in its header's `tabs`: its panes
 * (`Details`; `Issue` on lists; `Epic · PAY-776` on an epic's page,
 * `Project · PAY-776` on a project's), then `✦ Assistant` while the chat is
 * the side panel's tab. A `Segmented`, as Inbox's `All | Unread`.
 */
export function SidePanelSwitchPresenter({
  panes,
  assistant,
  shown,
  onShow,
}: {
  panes: readonly SegmentedOption<string>[];
  /** Offers the Assistant's segment (the chat is the panel's tab). */
  assistant: boolean;
  /** A pane's value, or `ASSISTANT_PANE`. */
  shown: string;
  onShow: (pane: string) => void;
}) {
  const options: SegmentedOption<string>[] = assistant
    ? [
        ...panes,
        {
          value: ASSISTANT_PANE,
          label: 'Assistant',
          lead: <Icon name="sparkle" size="sm" />,
        },
      ]
    : [...panes];
  return (
    <Segmented
      testId="side-panel-switch"
      label="Side panel"
      options={options}
      value={shown}
      onChange={onShow}
    />
  );
}
