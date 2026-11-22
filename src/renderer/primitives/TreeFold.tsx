import { Disclosure } from './Disclosure';
import { testAttrs, type TestId } from './testId';
import styles from './TreeFold.module.css';

/**
 * A tree row's chevron, which folds the rows under it (a rail's Connections,
 * a Roadmap's epic); with no `fold`, the empty slot where it goes, so a leaf's
 * glyph lines up. Marked `data-fold`, so the row's list folds instead of
 * opening the row; the list keeps focus, so → and ← fold from the keyboard.
 */
export function TreeFold({
  testId,
  fold,
  label = 'rows',
}: {
  testId?: TestId;
  fold?: { expanded: boolean; onToggle: () => void };
  /** What it shows or hides, for its name (`Show issues`). */
  label?: string;
}) {
  if (!fold) return <span className={styles.fold} aria-hidden="true" />;
  return (
    <button
      {...testAttrs(testId)}
      type="button"
      data-fold=""
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      className={styles.fold}
      aria-label={`${fold.expanded ? 'Hide' : 'Show'} ${label}`}
      aria-expanded={fold.expanded}
      onClick={fold.onToggle}
    >
      <Disclosure expanded={fold.expanded} />
    </button>
  );
}
