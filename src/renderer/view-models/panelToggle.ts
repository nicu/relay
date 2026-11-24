// What `PanelTogglePresenter` draws, shaped.

/** A page's right panel toggle: open, its name, shortcut and what it runs. */
export interface PanelToggleView {
  open: boolean;
  label: string;
  shortcut?: string;
  onToggle: () => void;
}
