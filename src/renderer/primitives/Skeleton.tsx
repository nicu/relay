import styles from './Skeleton.module.css';

/** Placeholder line; width is a fraction of the container (0–1). */
export function Skeleton({ width }: { width: number }) {
  return <div className={styles.line} style={{ width: `${width * 100}%` }} />;
}

/**
 * A section's content while it loads: a few placeholder lines, each its
 * fraction of the width. Every panel section loads with these, never a
 * spinner and its words.
 */
export function SkeletonLines({
  widths,
  testId,
}: {
  widths: readonly number[];
  testId?: string;
}) {
  return (
    <div data-testid={testId} className={styles.lines} aria-busy="true">
      {widths.map((width, index) => (
        <Skeleton key={index} width={width} />
      ))}
    </div>
  );
}
