import type { ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './WindowFrameLayout.module.css';

export type SidebarMode = 'full' | 'rail';

interface WindowFrameLayoutProps {
  sidebarMode: SidebarMode;
  inspectorOpen: boolean;
  titleBar: ReactNode;
  sidebar: ReactNode;
  main: ReactNode;
  inspector: ReactNode;
}

/**
 * Every screen:   ┌──────────── title bar ────────────┐
 *                 │ nav │       main       │ inspector │
 *                 └─────┴──────────────────┴───────────┘
 */
export function WindowFrameLayout({
  sidebarMode,
  inspectorOpen,
  titleBar,
  sidebar,
  main,
  inspector,
}: WindowFrameLayoutProps) {
  return (
    <div className={styles.frame}>
      {titleBar}
      <div className={styles.body}>
        <Surface
          as="nav"
          tone="side"
          edge="right"
          label="Primary"
          className={
            sidebarMode === 'rail'
              ? `${styles.sidebar} ${styles.rail}`
              : styles.sidebar
          }
        >
          {sidebar}
        </Surface>
        <Surface as="main" tone="area" className={styles.main}>
          {main}
        </Surface>
        {inspectorOpen && (
          <Surface
            as="aside"
            tone="side"
            edge="left"
            label="Inspector"
            className={styles.inspector}
          >
            {inspector}
          </Surface>
        )}
      </div>
    </div>
  );
}
