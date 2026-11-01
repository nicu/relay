import type { ReactNode } from 'react';
import { HeaderBar, Icon, Text, type IconName } from '../primitives';

/**
 * An editor panel's header: `≡ Rule` or `✦ Recipe` … `Saved`; given the
 * side panel's switch (`Rule · ✦ Assistant`), the switch in its place.
 */
export function EditorHeaderPresenter({
  icon,
  title,
  saved,
  sideSwitch,
}: {
  icon: IconName;
  title: string;
  saved: boolean;
  sideSwitch?: ReactNode;
}) {
  return (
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
}
