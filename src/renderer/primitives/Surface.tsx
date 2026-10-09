import type { ReactNode } from 'react';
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
  tone: SurfaceTone;
  /** Draws a 1px separator on this side. */
  edge?: SurfaceEdge;
  /** `sep` between window regions (default), `line` between columns. */
  edgeTone?: 'sep' | 'line';
  as?: 'div' | 'header' | 'nav' | 'main' | 'aside' | 'section' | 'footer';
  /** Arrangement class supplied by a Layout. */
  className?: string;
  label?: string;
  children?: ReactNode;
}

/** A region of the window: owns its background and separator, nothing else. */
export function Surface({
  tone,
  edge,
  edgeTone = 'sep',
  as: Tag = 'div',
  className,
  label,
  children,
}: SurfaceProps) {
  const classes = [
    styles.surface,
    styles[tone],
    edge && styles[edge],
    edge && edgeTone === 'line' && styles.lineEdge,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag className={classes} aria-label={label}>
      {children}
    </Tag>
  );
}
