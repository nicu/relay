import type { DragEvent, ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './RuleRow.module.css';

interface RuleRowProps {
  testId?: TestId;
  /** The rule open in the editor. */
  selected?: boolean;
  /** Keyboard cursor, while the list has focus. */
  focused?: boolean;
  /** Being dragged. */
  dragging?: boolean;
  /** A drag would drop it here: a line above or below. */
  drop?: 'before' | 'after' | null;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave?: () => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  /** Before the body: the rule's switch, the recipe's icon. */
  lead: ReactNode;
  /** What it is (the rule's sentence, the recipe's name); shrinks first. */
  main: ReactNode;
  /** `RuleTag`s at the end, if any; on a narrow list they wrap under `main`. */
  tags?: ReactNode;
}

/**
 * One row of the Rules page or Recipes: at least 44px, a 2px accent bar when
 * open; lead · main · tags.
 */
export function RuleRow({
  testId,
  selected,
  focused,
  dragging,
  drop,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  lead,
  main,
  tags,
}: RuleRowProps) {
  const className = [
    styles.row,
    selected && styles.selected,
    focused && !selected && styles.focused,
    dragging && styles.dragging,
    drop === 'before' && styles.dropBefore,
    drop === 'after' && styles.dropAfter,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      {...testAttrs(testId, 'rule-row')}
      className={className}
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      {lead}
      <span className={styles.body}>
        {main}
        {tags && <span className={styles.tags}>{tags}</span>}
      </span>
    </div>
  );
}
