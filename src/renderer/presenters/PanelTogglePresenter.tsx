import { ToolButton } from '../primitives';

interface PanelTogglePresenterProps {
  side: 'left' | 'right';
  label: string;
  open: boolean;
  shortcut?: string;
  onToggle: () => void;
}

export function PanelTogglePresenter({
  side,
  label,
  open,
  shortcut,
  onToggle,
}: PanelTogglePresenterProps) {
  return (
    <ToolButton
      icon={side === 'left' ? 'sidebar-left' : 'sidebar-right'}
      label={label}
      pressed={open}
      shortcut={shortcut}
      onClick={onToggle}
    />
  );
}
