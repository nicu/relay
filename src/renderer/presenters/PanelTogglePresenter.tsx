import { HeaderItem, ToolButton } from '../primitives';

interface PanelTogglePresenterProps {
  side: 'left' | 'right';
  label: string;
  open: boolean;
  shortcut?: string;
  onToggle: () => void;
  /** `bar` in the title bar; `header` in a page's or panel's header. */
  size?: 'md' | 'header' | 'bar';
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
      quiet
      size={size}
      shortcut={shortcut}
      onClick={onToggle}
    />
  );
}

/** A page's right panel toggle: open, its name, shortcut and what it runs. */
export interface PanelToggleView {
  open: boolean;
  label: string;
  shortcut?: string;
  onToggle: () => void;
}

/** Folds last of a toolbar's actions: the panel's toggle stays in reach. */
const PANEL_TOGGLE_PRIORITY = 100;

/**
 * The right panel's toggle at the end of a page's toolbar (a `HeaderBar`
 * action, folding last), when the page's panel hides. Called, not mounted,
 * so the header sees its `HeaderItem`.
 */
export function headerPanelToggle(toggle: PanelToggleView | undefined) {
  if (!toggle) return null;
  return (
    <HeaderItem key="panel-toggle" priority={PANEL_TOGGLE_PRIORITY}>
      <PanelTogglePresenter side="right" size="header" {...toggle} />
    </HeaderItem>
  );
}
