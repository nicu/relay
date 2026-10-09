import type { ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './BoardLayout.module.css';

export interface BoardColumnSlot {
  id: string;
  header: ReactNode;
  body: ReactNode;
}

/** Equal columns side by side, scrolling sideways when the window is narrow. */
export function BoardLayout({ columns }: { columns: BoardColumnSlot[] }) {
  return (
    <div className={styles.board}>
      <div
        className={styles.columns}
        style={{
          gridTemplateColumns: `repeat(${columns.length}, minmax(var(--column-min-w), 1fr))`,
        }}
      >
        {columns.map((column, index) => (
          <Surface
            key={column.id}
            tone="area"
            edge={index < columns.length - 1 ? 'right' : undefined}
            edgeTone="line"
            className={styles.column}
          >
            {column.header}
            {column.body}
          </Surface>
        ))}
      </div>
    </div>
  );
}
