import styles from './NowLine.module.css';

/** The current time across today's column. Fills its slot's width. */
export function NowLine() {
  return <div className={styles.line} aria-hidden="true" />;
}
