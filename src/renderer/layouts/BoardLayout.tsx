import type { ReactNode } from 'react';
import { Surface, type SideRowDrag } from '../primitives';
import styles from './BoardLayout.module.css';

export interface BoardColumnSlot {
  id: string;
  header: ReactNode;
  body: ReactNode;
  /** Cards dropped on the column. */
  drop?: SideRowDrag;
  /** A card dragged over it would land here. */
  dropHint?: boolean;
  /** The card dragged can't land here. */
  dropOff?: boolean;
}

/** Equal columns side by side, scrolling sideways when the window is narrow. */
export function BoardLayout({ columns }: { columns: BoardColumnSlot[] }) {
  return (
    <div data-testid="board" className={styles.board}>
      <div
        className={styles.columns}
        style={{
          gridTemplateColumns: `repeat(${columns.length}, minmax(var(--column-min-w), 1fr))`,
        }}
      >
        {columns.map((column, index) => (
          <Surface
            testId={{ id: 'board-column', 'data-column-id': column.id }}
            key={column.id}
            tone="area"
            edge={index < columns.length - 1 ? 'right' : undefined}
            edgeTone="line"
            className={styles.column}
            drop={column.drop}
            dropHint={column.dropHint}
            dropOff={column.dropOff}
          >
            {column.header}
            {column.body}
          </Surface>
        ))}
      </div>
    </div>
  );
}
