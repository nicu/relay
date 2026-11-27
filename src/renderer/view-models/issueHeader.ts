// What `IssueHeaderPresenter` draws, shaped (docs/ui-structure.md › One
// issue view): the same header at both sizes of an issue, a peek's and its
// own page's.

import type { StatusKind } from '../../shared/workflow';
import type { EpicTone, IssueTypeKind } from '../../shared/workflow';
import type { IssueLinkActions } from '../primitives';
import type { DraftActions } from './draftActions';
import type { IssueLabelsView, PinToolView } from './issuePanel';
import type { PanelToggleView } from './panelToggle';

/** An issue at the size it shows: beside a list, or as its own page. */
export type IssueSize = 'peek' | 'full';

/** A header button's command: what it runs and its keys. */
export interface IssueHeaderAction {
  shortcut?: string;
  onClick: () => void;
}

export interface IssueHeaderView {
  size: IssueSize;
  issueKey: string;
  /** How the key reads (a draft's `New`). */
  keyLabel: string;
  /** Its status, an icon before its key, as every row draws a key. */
  status?: StatusKind;
  /** The issue's type, an icon before its key; an epic's in its colour. */
  type: { kind: IssueTypeKind; name: string; tone?: EpicTone };
  /** The issue's name before its key (an epic's page: `⚡ Payments PAY-760`). */
  name?: string;
  link: IssueLinkActions & { href: string };
  /** Full size: the trail before the key, the project first. */
  project?: { key: string; onOpen: () => void };
  epic?: {
    key: string;
    name: string;
    tone: EpicTone;
    link?: IssueLinkActions & { href: string };
  };
  parent?: { key: string; link: IssueLinkActions & { href: string } };
  /**
   * Its page: the status and assignee chips (each opens its menu); beside a
   * list they lead the chips under the title instead. None until it's known.
   */
  labels?: IssueLabelsView;
  draft?: DraftActions;
  pin: { pinned: boolean; look: PinToolView } & IssueHeaderAction;
  /** Start or Stop timer; an epic has none. */
  timer?: { running: boolean; onToggle: () => void };
  /** An epic has none. */
  logTime?: IssueHeaderAction;
  attach: IssueHeaderAction;
  copyLink: IssueHeaderAction;
  /** A peek: its issue in a tab. */
  openInTab?: IssueHeaderAction;
  openInBrowser: IssueHeaderAction;
  /** The Assistant about it, once a model is set up. */
  ask?: IssueHeaderAction;
  /** Its own page: the rail's toggle, last. */
  panelToggle?: PanelToggleView;
}
