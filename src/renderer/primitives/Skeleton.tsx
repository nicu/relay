import styles from './Skeleton.module.css';

/** Placeholder line; width is a fraction of the container (0–1). */
export function Skeleton({ width }: { width: number }) {
  return <div className={styles.line} style={{ width: `${width * 100}%` }} />;
}
