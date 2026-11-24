// What `SearchChipsPresenter` draws, shaped.

export interface SearchChipView {
  id: string;
  label: string;
  /** What it found; none for All. */
  count?: number;
}
