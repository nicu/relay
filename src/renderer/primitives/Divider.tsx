import styles from './Divider.module.css';

/** A hairline: across a column, or `vertical` between buttons in a row. */
export function Divider({ vertical }: { vertical?: boolean }) {
  return (
    <div
      className={vertical ? styles.vertical : styles.divider}
      role="separator"
      aria-orientation={vertical ? 'vertical' : undefined}
    />
  );
}
