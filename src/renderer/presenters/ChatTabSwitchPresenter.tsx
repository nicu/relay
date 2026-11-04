import { HeaderBar, Icon, Segmented } from '../primitives';

/** The side panel's two tabs while the chat is one of them. */
export type ChatTabPane = 'details' | 'assistant';

/**
 * The side panel's top row while the chat is its tab (as DevTools' panels):
 * `Details | ✦ Assistant`, the shown one raised. The panel's own header and
 * toolbar stay under it, on the Details tab.
 */
export function ChatTabSwitchPresenter({
  shown,
  onShow,
}: {
  shown: ChatTabPane;
  onShow: (pane: ChatTabPane) => void;
}) {
  return (
    <HeaderBar
      testId="assistant-tab-row"
      dense
      tabs={
        <Segmented
          testId="assistant-tab-switch"
          label="Side panel"
          options={[
            { value: 'details', label: 'Details' },
            {
              value: 'assistant',
              label: 'Assistant',
              lead: <Icon name="sparkle" size="sm" />,
            },
          ]}
          value={shown}
          onChange={onShow}
        />
      }
    />
  );
}
