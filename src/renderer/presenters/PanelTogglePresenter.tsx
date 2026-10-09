import { ToolButton } from '../primitives';

interface PanelTogglePresenterProps {
  side: 'left' | 'right';
  label: string;
  open: boolean;
  onToggle: () => void;
}

export function PanelTogglePresenter({
  side,
  label,
  open,
  onToggle,
}: PanelTogglePresenterProps) {
  return (
    <ToolButton
      icon={side === 'left' ? 'sidebar-left' : 'sidebar-right'}
      label={label}
      pressed={open}
      onClick={onToggle}
    />
  );
}
