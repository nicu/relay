import type { CSSProperties, ReactNode, Ref } from 'react';
import { Divider, Surface } from '../primitives';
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
  /** Dragged sidebar width in px (full mode); `--sidebar-w` when absent. */
  sidebarWidth?: number;
  /** The drag edge on the sidebar's right side, shown in full mode only. */
  sidebarResizer?: ReactNode;
  /** Dragged width in px; the variant's token width when absent. */
  inspectorWidth?: number;
  /** The drag edge on the inspector's left side. */
  inspectorResizer?: ReactNode;
  /**
   * The chat docked under the side panel's content (reference/
   * assistant-sticky), sharing the panel with it, split by its drag edge.
   */
  inspectorChat?: ReactNode;
  inspectorChatResizer?: ReactNode;
  /**
   * The chat as the side panel's tab: `inspectorTabs` (its `Details |
   * Assistant` row) over the panel, and while `inspectorChatTab` the chat
   * fills it, the panel's content kept but hidden.
   */
  inspectorTabs?: ReactNode;
  inspectorChatTab?: boolean;
  /** The docked chat's region, measured when a drag starts. */
  inspectorChatRef?: Ref<HTMLDivElement>;
  /** The docked chat's dragged height in px; it shares the panel evenly when absent. */
  inspectorChatHeight?: number;
  /** Over the whole window under the title bar: the floating chat, or its pill. */
  overlay?: ReactNode;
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
  sidebarWidth,
  sidebarResizer,
  inspectorWidth,
  inspectorResizer,
  inspectorChat,
  inspectorChatResizer,
  inspectorTabs,
  inspectorChatTab = false,
  inspectorChatRef,
  inspectorChatHeight,
  overlay,
  toast,
  toastRaised = false,
}: WindowFrameLayoutProps) {
  // On the frame, so the title bar's lead column follows the sidebar.
  const sizes: Record<string, string> = {};
  if (sidebarWidth !== undefined) sizes['--sidebar-size'] = `${sidebarWidth}px`;
  if (inspectorWidth !== undefined) {
    sizes['--inspector-size'] = `${inspectorWidth}px`;
  }
  if (inspectorChatHeight !== undefined) {
    sizes['--inspector-chat-size'] = `${inspectorChatHeight}px`;
  }
  return (
    <div
      data-testid="window-frame"
      className={styles.frame}
      style={sizes as CSSProperties}
    >
      {titleBar}
      <div className={styles.body}>
        <Surface
          testId="window-frame-sidebar"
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
        {sidebarMode === 'full' && sidebarResizer && (
          <div className={styles.resizer}>{sidebarResizer}</div>
        )}
        <Surface
          testId="window-frame-main"
          as="main"
          tone="area"
          className={styles.main}
        >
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
            testId="window-frame-inspector"
            as="aside"
            tone="side"
            edge="left"
            label="Inspector"
            className={styles.inspector}
          >
            {inspectorTabs && (
              <div className={styles.tabs}>{inspectorTabs}</div>
            )}
            <div
              className={[
                styles.inspectorBody,
                inspectorVariant === 'detail' && styles.detail,
              ]
                .filter(Boolean)
                .join(' ')}
              hidden={inspectorChatTab}
            >
              {inspector}
            </div>
            {inspectorChat && (
              <>
                {!inspectorChatTab && (
                  <>
                    <div className={styles.chatResizer}>
                      {inspectorChatResizer}
                    </div>
                    <Divider />
                  </>
                )}
                <div
                  ref={inspectorChatRef}
                  data-testid="window-frame-chat"
                  className={
                    inspectorChatHeight === undefined || inspectorChatTab
                      ? styles.chat
                      : `${styles.chat} ${styles.sized}`
                  }
                >
                  {inspectorChat}
                </div>
              </>
            )}
          </Surface>
        )}
        {overlay}
      </div>
    </div>
  );
}
