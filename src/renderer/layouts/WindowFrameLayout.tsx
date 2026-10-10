import type { CSSProperties, ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './WindowFrameLayout.module.css';

export type SidebarMode = 'full' | 'rail';

interface WindowFrameLayoutProps {
  sidebarMode: SidebarMode;
  inspectorOpen: boolean;
  /**
   * `panel`: padded side panel. `detail`: a wider, edge-to-edge item view
   * that brings its own header and footer.
   */
  inspectorVariant?: 'panel' | 'detail';
  titleBar: ReactNode;
  sidebar: ReactNode;
  main: ReactNode;
  inspector: ReactNode;
  /** Dragged width in px; the variant's token width when absent. */
  inspectorWidth?: number;
  /** The drag edge on the inspector's left side. */
  inspectorResizer?: ReactNode;
  /** A transient message floating at the bottom centre of the main area. */
  toast?: ReactNode;
  /** Lift the toast above the bulk bar, which shows in the same spot. */
  toastRaised?: boolean;
}

/**
 * Every screen:   ┌──────────── title bar ────────────┐
 *                 │ nav │       main       │ inspector │
 *                 └─────┴──────────────────┴───────────┘
 */
export function WindowFrameLayout({
  sidebarMode,
  inspectorOpen,
  inspectorVariant = 'panel',
  titleBar,
  sidebar,
  main,
  inspector,
  inspectorWidth,
  inspectorResizer,
  toast,
  toastRaised = false,
}: WindowFrameLayoutProps) {
  return (
    <div className={styles.frame}>
      {titleBar}
      <div
        className={styles.body}
        style={
          inspectorWidth === undefined
            ? undefined
            : ({ '--inspector-size': `${inspectorWidth}px` } as CSSProperties)
        }
      >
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
          {toast && (
            <div
              className={
                toastRaised ? `${styles.toast} ${styles.raised}` : styles.toast
              }
            >
              {toast}
            </div>
          )}
        </Surface>
        {inspectorOpen && inspectorResizer && (
          <div className={styles.resizer}>{inspectorResizer}</div>
        )}
        {inspectorOpen && (
          <Surface
            as="aside"
            tone="side"
            edge="left"
            label="Inspector"
            className={
              inspectorVariant === 'detail'
                ? `${styles.inspector} ${styles.detail}`
                : styles.inspector
            }
          >
            {inspector}
          </Surface>
        )}
      </div>
    </div>
  );
}
