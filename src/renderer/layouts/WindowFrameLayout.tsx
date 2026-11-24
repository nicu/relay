import type { CSSProperties, ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './WindowFrameLayout.module.css';

/** `hidden`: closed entirely, the page's card reaching the window's left. */
export type SidebarMode = 'full' | 'rail' | 'hidden';

interface WindowFrameLayoutProps {
  sidebarMode: SidebarMode;
  inspectorOpen: boolean;
  /**
   * `panel`: padded side panel. `detail`: a wider, edge-to-edge item view
   * that brings its own header and footer.
   */
  inspectorVariant?: 'panel' | 'detail';
  /** The right panel's tone against the page (preference `panelTone`). */
  inspectorTone?: 'panel-darker' | 'area' | 'panel-lighter';
  titleBar: ReactNode;
  sidebar: ReactNode;
  main: ReactNode;
  inspector: ReactNode;
  /** Dragged sidebar width in px (full mode); `--sidebar-w` when absent. */
  sidebarWidth?: number;
  /** The drag edge on the sidebar's right side, shown in full mode only. */
  sidebarResizer?: ReactNode;
  /** Dragged width in px; the variant's token width when absent. */
  inspectorWidth?: number;
  /** The drag edge on the inspector's left side. */
  inspectorResizer?: ReactNode;
  /** Under the page and the side panel: the status bar. */
  statusBar?: ReactNode;
  /** Over the page and the side panel, above the status bar: the floating chat. */
  overlay?: ReactNode;
  /** The find bar (⌘F), floating at the main area's top right. */
  find?: ReactNode;
  /** A transient message floating at the bottom centre of the main area. */
  toast?: ReactNode;
  /** Lift the toast above the bulk bar, which shows in the same spot. */
  toastRaised?: boolean;
}

/**
 * Every screen, on the window's --desk:
 *                 ┌──── title bar: controls · tabs ────┐
 *                 │ nav ╭─────── main ───┬ inspector ╮ │
 *                 │     ╰────────────────────────────╯ │
 *                 │           status bar               │
 *                 └────────────────────────────────────┘
 * The sidebar and the status bar sit on the desk with no line; the page and
 * its side panel are an inset card.
 */
export function WindowFrameLayout({
  sidebarMode,
  inspectorOpen,
  inspectorVariant = 'panel',
  inspectorTone = 'area',
  titleBar,
  sidebar,
  main,
  inspector,
  sidebarWidth,
  sidebarResizer,
  inspectorWidth,
  inspectorResizer,
  statusBar,
  overlay,
  find,
  toast,
  toastRaised = false,
}: WindowFrameLayoutProps) {
  // On the frame, so the title bar's lead column follows the sidebar.
  const sizes: Record<string, string> = {};
  if (sidebarWidth !== undefined) sizes['--sidebar-size'] = `${sidebarWidth}px`;
  if (inspectorWidth !== undefined) {
    sizes['--inspector-size'] = `${inspectorWidth}px`;
  }
  return (
    <div
      data-testid="window-frame"
      className={styles.frame}
      style={sizes as CSSProperties}
    >
      {titleBar}
      <Surface
        tone="ground"
        className={
          sidebarMode === 'hidden'
            ? `${styles.body} ${styles.sidebarHidden}`
            : styles.body
        }
      >
        {sidebarMode !== 'hidden' && (
          <Surface
            testId="window-frame-sidebar"
            as="nav"
            tone="frame"
            label="Primary"
            className={
              sidebarMode === 'rail'
                ? `${styles.sidebar} ${styles.rail}`
                : styles.sidebar
            }
          >
            {sidebar}
          </Surface>
        )}
        {sidebarMode === 'full' && sidebarResizer && (
          <div className={styles.resizer}>{sidebarResizer}</div>
        )}
        <div className={styles.work}>
          <Surface tone="area" rounded framed className={styles.panes}>
            <Surface
              testId="window-frame-main"
              as="main"
              tone="area"
              className={styles.main}
              findable
            >
              {main}
              {find && (
                // Find in page never searches its own bar.
                <div className={styles.find} data-find-skip>
                  {find}
                </div>
              )}
              {toast && (
                <div
                  className={
                    toastRaised
                      ? `${styles.toast} ${styles.raised}`
                      : styles.toast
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
                testId="window-frame-inspector"
                as="aside"
                tone={inspectorTone}
                edge="left"
                label="Side panel"
                className={styles.inspector}
                findable
              >
                <div
                  className={[
                    styles.inspectorBody,
                    inspectorVariant === 'detail' && styles.detail,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {inspector}
                </div>
              </Surface>
            )}
            {overlay}
          </Surface>
          {/* On the desk under the card, as part of the window's frame. */}
          {statusBar}
        </div>
      </Surface>
    </div>
  );
}
