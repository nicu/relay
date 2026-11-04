import { Dot, SideRow } from '../primitives';
import styles from './ConceptTreeRowPresenter.module.css';

/**
 * A concept in the Product page's tree, on the sidebar's row: its name,
 * how much is known about it, and a dot when it changed lately (named for
 * assistive tech and on hover).
 */
export function ConceptTreeRowPresenter({
  id,
  name,
  count,
  changed,
  depth,
  hasChildren,
  expanded,
  selected,
  focused,
}: {
  id: string;
  name: string;
  count: number;
  changed: boolean;
  /** 0 at the root. */
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <SideRow
      testId={{ id: 'concept-tree-row', 'data-concept': id }}
      kind="group"
      label={name}
      icon="book"
      depth={depth}
      expanded={hasChildren ? expanded : undefined}
      active={selected}
      focused={focused}
      tooltip={changed ? `${name} · changed lately` : name}
      trailing={
        <span className={styles.trailing}>
          {changed && (
            <span
              data-testid="concept-tree-row-changed"
              role="img"
              aria-label="Changed lately"
            >
              <Dot tone="sel" />
            </span>
          )}
          {count}
        </span>
      }
    />
  );
}
