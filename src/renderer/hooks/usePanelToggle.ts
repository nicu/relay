import { createContext, useContext } from 'react';
import type { PanelToggleView } from '../view-models/panelToggle';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';

/** The shown page's right panel, as the window frame holds it. */
export interface PanelToggleState {
  /** What the page's toggle opens: its rail (`railKind`), a list page's peek, or none. */
  toggles: 'rail' | 'peek' | null;
  open: boolean;
}

export const PanelToggle = createContext<PanelToggleState>({
  toggles: null,
  open: false,
});

/**
 * The right panel's toggle for the page's toolbar (docs/ui-structure.md ›
 * Header bars): a page's rail, a list page's peek (Space's, shown), or none
 * on a split page.
 */
export function usePanelToggle(): PanelToggleView | undefined {
  const { toggles, open } = useContext(PanelToggle);
  const { shortcutFor } = usePlatform();
  if (!toggles) return undefined;
  if (toggles === 'peek') {
    return {
      open,
      label: open ? 'Close peek' : 'Peek at the selected issue',
      shortcut: shortcutFor('issues.peek'),
      onToggle: () => void runCommand('view.togglePeek', undefined),
    };
  }
  return {
    open,
    label: open ? 'Hide right panel' : 'Show right panel',
    shortcut: shortcutFor('view.toggleSidePanel'),
    onToggle: () => void runCommand('view.toggleSidePanel', undefined),
  };
}
