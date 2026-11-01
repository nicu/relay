import { ToolButton } from '../primitives';

interface PanelTogglePresenterProps {
  side: 'left' | 'right';
  label: string;
  open: boolean;
  shortcut?: string;
  onToggle: () => void;
  /** `md` in the title bar; `header` in a panel's header. */
  size?: 'md' | 'header';
}

export function PanelTogglePresenter({
  side,
  label,
  open,
  shortcut,
  onToggle,
  size,
}: PanelTogglePresenterProps) {
  return (
    <ToolButton
      testId={side === 'left' ? 'panel-toggle-left' : 'panel-toggle-right'}
      icon={side === 'left' ? 'sidebar-left' : 'sidebar-right'}
      label={label}
      pressed={open}
      size={size}
      shortcut={shortcut}
      onClick={onToggle}
    />
  );
}
