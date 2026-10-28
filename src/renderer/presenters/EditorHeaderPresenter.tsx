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
  /** Text, or marked text (a mail's subject with its evidence). */
  title: ReactNode;
  saved: boolean;
  sideSwitch?: ReactNode;
}) {
  return (
    <HeaderBar
      dense
      controls
      tabs={sideSwitch || undefined}
      actions={saved && <Text variant="status">Saved</Text>}
    >
      {!sideSwitch && (
        <>
          <Icon name={icon} size="header" />
          <Text variant="windowTitle">{title}</Text>
        </>
      )}
    </HeaderBar>
  );
}
