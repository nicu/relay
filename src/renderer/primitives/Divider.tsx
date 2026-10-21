import styles from './Divider.module.css';

/**
 * A hairline: across a column, `vertical` between buttons in a row, or
 * `column` between two columns, their full height.
 */
export function Divider({
  vertical,
  column,
}: {
  vertical?: boolean;
  column?: boolean;
}) {
  return (
    <div
      className={
        column ? styles.column : vertical ? styles.vertical : styles.divider
      }
      role="separator"
      aria-orientation={vertical || column ? 'vertical' : undefined}
    />
  );
}
