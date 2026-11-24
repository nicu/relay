// What `PaletteListPresenter` draws, shaped.

import type { EpicTone, StatusKind } from '../../shared/workflow';
import type { IconName } from '../primitives';
import type { IssueTypeView } from './issueRow';

export interface PaletteListRowView {
  id: string;
  icon?: IconName;
  /** Issue rows show their status glyph instead of an icon. */
  status?: StatusKind;
  issueKey?: string;
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  label: string;
  match?: [number, number];
  /** Where an issue matched beyond its summary. */
  excerpt?: { label: string; runs: { text: string; hit?: boolean }[] };
  epic?: { name: string; tone: EpicTone };
  /** Has a tab, or is pinned: a dot or a star before `meta`. */
  mark?: 'open' | 'pinned';
  meta?: string;
  /** Shortcut, one key cap each. */
  keys?: string[];
}

export interface PaletteListSectionView<
  Row extends PaletteListRowView = PaletteListRowView,
> {
  id: string;
  title: string;
  rows: Row[];
}
