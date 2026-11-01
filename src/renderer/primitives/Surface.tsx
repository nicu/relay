import type { ReactNode } from 'react';
import type { SideRowDrag } from './SideRow';
import { testAttrs, type TestId } from './testId';
import styles from './Surface.module.css';

export type SurfaceTone =
  | 'desk'
  | 'win'
  | 'side'
  | 'area'
  | 'region'
  | 'card'
  | 'inset';
export type SurfaceEdge = 'top' | 'right' | 'bottom' | 'left';

interface SurfaceProps {
  testId?: TestId;
  tone: SurfaceTone;
  /** Draws a 1px separator on this side. */
  edge?: SurfaceEdge;
  /** `sep` between window regions (default), `line` between columns. */
  edgeTone?: 'sep' | 'line';
  as?: 'div' | 'header' | 'nav' | 'main' | 'aside' | 'section' | 'footer';
  /** Arrangement class supplied by a Layout. */
  className?: string;
  label?: string;
  /** Drag and drop: what drops on it (a board column takes cards). */
  drop?: SideRowDrag;
  /** A drag over it would land here: tinted with the accent. */
  dropHint?: boolean;
  /** What's dragged can't land here: dimmed. */
  dropOff?: boolean;
  children?: ReactNode;
}

/** A region of the window: owns its background and separator, nothing else. */
export function Surface({
  testId,
  tone,
  edge,
  edgeTone = 'sep',
  as: Tag = 'div',
  className,
  label,
  drop,
  dropHint,
  dropOff,
  children,
}: SurfaceProps) {
  const classes = [
    styles.surface,
    styles[tone],
    edge && styles[edge],
    edge && edgeTone === 'line' && styles.lineEdge,
    dropHint && styles.dropHint,
    dropOff && styles.dropOff,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag
      {...testAttrs(testId)}
      className={classes}
      aria-label={label}
      {...drop}
    >
      {children}
    </Tag>
  );
}
