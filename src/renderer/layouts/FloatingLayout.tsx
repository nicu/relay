import type { CSSProperties, ReactNode, Ref } from 'react';
import styles from './FloatingLayout.module.css';

/** A popup placed at a window position (under the element it belongs to). */
export function FloatingLayout({
  x,
  y,
  floatingRef,
  children,
}: {
  x: number;
  y: number;
  floatingRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const at = { '--float-x': `${x}px`, '--float-y': `${y}px` } as CSSProperties;
  return (
    <div ref={floatingRef} className={styles.floating} style={at}>
      {children}
    </div>
  );
}
