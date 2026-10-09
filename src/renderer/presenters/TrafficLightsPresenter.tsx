import { TrafficLight } from '../primitives';
import styles from './TrafficLightsPresenter.module.css';

interface TrafficLightsPresenterProps {
  /** macOS paints the real lights; we only hold their place. */
  ghost: boolean;
}

export function TrafficLightsPresenter({ ghost }: TrafficLightsPresenterProps) {
  // The native lights' size and spacing differ between macOS releases, so the
  // reserved space follows the bounds the OS reports rather than the mockup.
  if (ghost) return <span className={styles.reserve} aria-hidden="true" />;
  return (
    <span className={styles.lights}>
      <TrafficLight tone="close" />
      <TrafficLight tone="minimize" />
      <TrafficLight tone="zoom" />
    </span>
  );
}
