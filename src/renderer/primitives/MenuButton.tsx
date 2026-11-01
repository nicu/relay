import type { IconName } from './Icon';
import { menuAnchor, type MenuPoint } from './menuAnchor';
import { ToolButton } from './ToolButton';
import { type TestId } from './testId';

interface MenuButtonProps {
  testId?: TestId;
  /** Defaults to ⋯. */
  icon?: IconName;
  label: string;
  /** See `ToolButton`; defaults to `sm`, an entry's inline ⋯. */
  size?: 'md' | 'header' | 'sm';
  /** Its menu is open: keep it highlighted. */
  expanded?: boolean;
  /** Called with the point under the button where its menu opens. */
  onMenu: (at: MenuPoint) => void;
}

/**
 * An icon button that drops a menu under itself. The click stays here, so a
 * ⋯ inside a clickable block doesn't also click the block.
 */
export function MenuButton({
  testId,
  icon = 'more',
  label,
  size = 'sm',
  expanded,
  onMenu,
}: MenuButtonProps) {
  return (
    <ToolButton
      testId={testId}
      icon={icon}
      label={label}
      size={size}
      popup
      expanded={expanded}
      onClick={(event) => {
        event.stopPropagation();
        onMenu(menuAnchor(event.currentTarget));
      }}
    />
  );
}
