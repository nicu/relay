import type { ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './DryRunLayout.module.css';

/**
 * The dry run sheet's inside:  ┌ header ─────────────────────┐
 *                              │ list (Needs me's) │ tabs    │
 *                              │                   │ detail  │
 *                              └───────────────────┴─────────┘
 * `notice` sits above the list; `toast` floats over its bottom.
 */
export function DryRunLayout({
  header,
  list,
  notice,
  tabs,
  detail,
  toast,
}: {
  header: ReactNode;
  list: ReactNode;
  notice?: ReactNode;
  tabs: ReactNode;
  detail: ReactNode;
  toast?: ReactNode;
}) {
  return (
    <>
      {header}
      <div className={styles.body}>
        <div className={styles.main}>
          {notice}
          {list}
          {toast && <div className={styles.toast}>{toast}</div>}
        </div>
        <Surface
          as="aside"
          tone="side"
          edge="left"
          edgeTone="line"
          label="Selected result"
          className={styles.detail}
        >
          {tabs}
          <div className={styles.content}>{detail}</div>
        </Surface>
      </div>
    </>
  );
}
