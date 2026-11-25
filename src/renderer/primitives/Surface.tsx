import type { ReactNode, Ref } from 'react';
import type { SideRowDrag } from './SideRow';
import { testAttrs, type TestId } from './testId';
import styles from './Surface.module.css';

export type SurfaceTone =
  | 'desk'
  /** The frame's own parts (title row, sidebar, status bar): its palette too. */
  | 'frame'
  /** Around the page's card: the frame's colour alone, the page's palette kept. */
  | 'ground'
  | 'win'
  | 'side'
  /** The right panel a step darker or lighter than the page (`panelTone`). */
  | 'panel-darker'
  | 'panel-lighter'
  | 'area'
  | 'region'
  | 'card'
  | 'inset'
  | 'band';
export type SurfaceEdge = 'top' | 'right' | 'bottom' | 'left';

interface SurfaceProps {
  testId?: TestId;
  tone: SurfaceTone;
  /** Draws a 1px separator on this side. */
  edge?: SurfaceEdge;
  /** `sep` between window regions (default), `line` between columns. */
  edgeTone?: 'sep' | 'line';
  as?: 'div' | 'header' | 'nav' | 'main' | 'aside' | 'section' | 'footer';
  /** Its corners rounded (`--radius-card`): a band in a panel. */
  rounded?: boolean;
  /** Raised off the desk: a faint ring and a soft shadow (the page's card). */
  framed?: boolean;
  /** Arrangement class supplied by a Layout. */
  className?: string;
  label?: string;
  /** Drag and drop: what drops on it (a board column takes cards). */
  drop?: SideRowDrag;
  /** A drag over it would land here: tinted with the accent. */
  dropHint?: boolean;
  /** What's dragged can't land here: dimmed. */
  dropOff?: boolean;
  /** Find in page (⌘F) searches its text (`data-find-region`). */
  findable?: boolean;
  /** Not reachable while it leaves (a panel animating out). */
  inert?: boolean;
  /** For a layout that waits on its animations (`usePresence`). */
  ref?: Ref<HTMLElement>;
  children?: ReactNode;
}

/** A region of the window: owns its background and separator, nothing else. */
export function Surface({
  testId,
  tone,
  edge,
  edgeTone = 'sep',
  as: Tag = 'div',
  rounded,
  framed,
  className,
  label,
  drop,
  dropHint,
  dropOff,
  findable,
  inert,
  ref,
  children,
}: SurfaceProps) {
  const classes = [
    styles.surface,
    styles[tone],
    edge && styles[edge],
    edge && edgeTone === 'line' && styles.lineEdge,
    rounded && styles.rounded,
    framed && styles.framed,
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
      data-find-region={findable || undefined}
      // A custom frame's palette applies under it (tokens.css).
      data-frame-surface={tone === 'frame' || undefined}
      {...drop}
      inert={inert}
      ref={ref as Ref<HTMLDivElement>}
    >
      {children}
    </Tag>
  );
}
