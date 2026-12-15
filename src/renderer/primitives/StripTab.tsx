import type { DragEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { Icon } from './Icon';
import { isMenuKey, menuAnchor } from './menuAnchor';
import { testAttrs, type TestId } from './testId';
import styles from './StripTab.module.css';

/** What the strip's drag gives a tab: where it may land, and the hint. */
export interface StripTabDrag {
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  /** A tab dragged over this one lands on this side of it. */
  hint?: 'before' | 'after';
  dragging?: boolean;
}

interface StripTabProps {
  testId?: TestId;
  label: string;
  /** Its page's icon, or an issue's type. */
  lead: ReactNode;
  /** The full name, on hover. */
  tooltip?: string;
  active: boolean;
  /** Icon only, its own narrow width. */
  pinned?: boolean;
  closeLabel: string;
  /** Its keys, for the ×'s tooltip (`⌘W`). */
  closeShortcut?: string;
  /** A click: `newTab` when ⌘ / Ctrl was held. */
  onSelect: () => void;
  /** Its × and middle-click; none: it doesn't close (the only tab). */
  onClose?: () => void;
  onMenu: (at?: { x: number; y: number }) => void;
  drag?: StripTabDrag;
}

/**
 * One tab of the title bar's strip: its page's icon and name, an × on
 * hover. A middle-click closes it, as in a browser; it never drags the
 * window.
 */
export function StripTab({
  testId,
  label,
  lead,
  tooltip,
  active,
  pinned,
  closeLabel,
  closeShortcut,
  onSelect,
  onClose,
  onMenu,
  drag,
}: StripTabProps) {
  const className = [
    styles.tab,
    active && styles.active,
    pinned && styles.pinned,
    drag?.hint && styles[drag.hint],
    drag?.dragging && styles.dragging,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      {...testAttrs(testId, 'strip-tab', label)}
      role="tab"
      aria-selected={active}
      aria-label={pinned ? `${label} (pinned)` : label}
      data-tooltip={tooltip ?? label}
      className={className}
      draggable={!!drag}
      onDragStart={drag?.onDragStart}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
      onDragEnd={drag?.onDragEnd}
      onMouseDown={(event: MouseEvent) => {
        // No autoscroll on a middle-click.
        if (event.button === 1) event.preventDefault();
        else if (event.button === 0) onSelect();
      }}
      onAuxClick={(event: MouseEvent) => {
        if (event.button !== 1) return;
        event.preventDefault();
        onClose?.();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu();
      }}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (isMenuKey(event)) {
          event.preventDefault();
          onMenu(menuAnchor(event.currentTarget));
        }
      }}
    >
      <span className={styles.lead}>{lead}</span>
      {!pinned && <span className={styles.label}>{label}</span>}
      {!pinned && onClose && (
        <button
          type="button"
          data-testid="strip-tab-close"
          className={styles.close}
          aria-label={closeLabel}
          data-tooltip={closeLabel}
          data-shortcut={closeShortcut}
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
        >
          <Icon name="close" size="sm" />
        </button>
      )}
    </div>
  );
}
