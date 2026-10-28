import type { ReactNode } from 'react';
import {
  HeaderBar,
  Icon,
  Text,
  ToolButton,
  type IconName,
} from '../primitives';

/** A header button: `↗ Open in Gmail`. */
export interface EditorHeaderTool {
  icon: IconName;
  label: string;
  shortcut?: string;
  onClick: () => void;
}

/**
 * An editor panel's header: `≡ Rule` or `✦ Recipe` … `Saved`, and its
 * buttons (a mail thread's Open in Gmail); given the side panel's switch
 * (`Rule · ✦ Assistant`), the switch in its place.
 */
export function EditorHeaderPresenter({
  icon,
  title,
  saved,
  tools = [],
  sideSwitch,
}: {
  icon: IconName;
  /** Text, or marked text (a mail's subject with its evidence). */
  title: ReactNode;
  saved: boolean;
  tools?: EditorHeaderTool[];
  sideSwitch?: ReactNode;
}) {
  return (
    <HeaderBar
      dense
      controls
      tabs={sideSwitch || undefined}
      actions={
        <>
          {saved && <Text variant="status">Saved</Text>}
          {tools.map((tool) => (
            <ToolButton
              key={tool.label}
              size="header"
              icon={tool.icon}
              label={tool.label}
              shortcut={tool.shortcut}
              onClick={tool.onClick}
            />
          ))}
        </>
      }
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
