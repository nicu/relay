// What `PaneHeaderPresenter` draws, shaped: a page pane's tools and its way out.

import type { IconName } from '../primitives';

/** A header button: an issue's Log time, Copy link. */
export interface DetailHeaderTool {
  /** How long it stays as the header narrows (`LEAVE`: folds first). */
  priority?: number;
  icon: IconName;
  label: string;
  /**
   * What it runs, when it's a command (`errors.retryChange`): tests find it by
   * that (`data-tool`), whatever its words; else by its label.
   */
  command?: string;
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Open in tab and Open in browser, after a divider at the row's end. */
export interface DetailHeaderLeave {
  onOpenInTab?: () => void;
  openInTabShortcut?: string;
  onOpenInJira?: () => void;
  openInJiraShortcut?: string;
}
