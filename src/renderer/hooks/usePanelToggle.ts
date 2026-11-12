import { createContext, useContext } from 'react';
import type { PanelToggleView } from '../presenters/PanelTogglePresenter';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';

/** The shown page's right panel, as the window frame holds it. */
export interface PanelToggleState {
  /** The page's panel can hide (`panelKind`). */
  toggles: boolean;
  open: boolean;
}

export const PanelToggle = createContext<PanelToggleState>({
  toggles: false,
  open: false,
});

/**
 * The right panel's toggle for the page's toolbar (docs/ui-structure.md ›
 * Header bars), or none when the page's panel doesn't hide.
 */
export function usePanelToggle(): PanelToggleView | undefined {
  const { toggles, open } = useContext(PanelToggle);
  const { shortcutFor } = usePlatform();
  if (!toggles) return undefined;
  return {
    open,
    label: open ? 'Hide right panel' : 'Show right panel',
    shortcut: shortcutFor('view.toggleInspector'),
    onToggle: () => void runCommand('view.toggleInspector', undefined),
  };
}
