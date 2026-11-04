import type { ReactNode } from 'react';
import { HeaderBar, Icon, Text, type IconName } from '../primitives';
import type { AskAssistant } from './AskAssistantPresenter';
import { PanelToolbarPresenter } from './PanelToolbarPresenter';

/**
 * An editor panel's header: `≡ Rule` or `✦ Recipe` … `Saved`; given the
 * side panel's switch (`Rule · ✦ Assistant`), the switch in its place.
 * Under it, while a model is set up, the panel's toolbar row with ✦ Ask
 * the Assistant (`PanelToolbarPresenter`).
 */
export function EditorHeaderPresenter({
  icon,
  title,
  saved,
  sideSwitch,
  assistant,
}: {
  icon: IconName;
  title: string;
  saved: boolean;
  sideSwitch?: ReactNode;
  assistant?: AskAssistant;
}) {
  const header = (
    <HeaderBar
      testId="editor-header"
      dense
      controls
      tabs={sideSwitch || undefined}
      actions={
        saved && (
          <Text testId="editor-header-saved" variant="status">
            Saved
          </Text>
        )
      }
    >
      {!sideSwitch && (
        <>
          <Icon name={icon} size="header" />
          <Text testId="editor-header-title" variant="windowTitle">
            {title}
          </Text>
        </>
      )}
    </HeaderBar>
  );
  if (!assistant) return header;
  return (
    <>
      {header}
      <PanelToolbarPresenter assistant={assistant} />
    </>
  );
}
