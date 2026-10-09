import { Skeleton } from '../primitives';
import styles from './PlaceholderPresenter.module.css';

interface PlaceholderPresenterProps {
  /** One skeleton line per entry, each a fraction of the available width. */
  lines: number[];
  density?: 'regular' | 'compact';
}

export function PlaceholderPresenter({
  lines,
  density = 'regular',
}: PlaceholderPresenterProps) {
  return (
    <div className={`${styles.stack} ${styles[density]}`} aria-hidden="true">
      {lines.map((width, index) => (
        <Skeleton key={index} width={width} />
      ))}
    </div>
  );
}
