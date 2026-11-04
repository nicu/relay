import type { KeyboardEvent, ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './ProductPageLayout.module.css';

/**
 * The Product page: its header over the section shown, which fills the
 * rest, and the section's key strip under it. The body runs the section's
 * view keys (`data-page-keys`), so the sidebar can hand them on.
 */
export function ProductPageLayout({
  header,
  body,
  keys,
  overlay,
  onKeyDown,
}: {
  header: ReactNode;
  body: ReactNode;
  keys?: ReactNode;
  /** Dialogs over the window (Record an answer). */
  overlay?: ReactNode;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  return (
    <div data-testid="product-page" className={styles.page}>
      {header}
      <div
        data-testid="product-page-body"
        className={styles.body}
        onKeyDown={onKeyDown}
      >
        {body}
      </div>
      {keys}
      {overlay}
    </div>
  );
}

/** The concepts' tree beside the concept (or release) shown. */
export function ProductSplitLayout({
  list,
  page,
  onKeyDown,
}: {
  list: ReactNode;
  page: ReactNode;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  return (
    <div
      data-testid="product-split"
      className={styles.split}
      onKeyDown={onKeyDown}
    >
      <Surface
        testId="product-split-list"
        tone="area"
        edge="right"
        edgeTone="line"
        className={styles.list}
      >
        {list}
      </Surface>
      <div data-testid="product-split-page" className={styles.column}>
        {page}
      </div>
    </div>
  );
}

/** A list's filter field over the list, the list filling the rest. */
export function FilteredListLayout({
  filter,
  note,
  list,
}: {
  filter: ReactNode;
  /** A quiet line between them (`12 to review`). */
  note?: ReactNode;
  list: ReactNode;
}) {
  return (
    <div className={styles.column}>
      <div className={styles.filter}>
        {filter}
        {note}
      </div>
      <div className={styles.column}>{list}</div>
    </div>
  );
}

/** A concept's (or release's) head, its tabs, then the tab's list. */
export function ConceptPageLayout({
  head,
  tabs,
  body,
}: {
  head: ReactNode;
  tabs?: ReactNode;
  body: ReactNode;
}) {
  return (
    <div data-testid="concept-page" className={styles.column}>
      <div className={styles.head}>{head}</div>
      {tabs}
      <div className={styles.column}>{body}</div>
    </div>
  );
}

/**
 * Ask: the question box and its reading, then the answer, in one centred
 * column that scrolls; the suggestions under it.
 */
export function AskLayout({
  box,
  answer,
  footer,
  onKeyDown,
}: {
  box: ReactNode;
  answer: ReactNode;
  footer?: ReactNode;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  return (
    <div data-testid="ask" className={styles.ask} onKeyDown={onKeyDown}>
      <div className={styles.askColumn}>
        {box}
        {answer}
        {footer}
      </div>
    </div>
  );
}
