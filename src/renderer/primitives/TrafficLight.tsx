import styles from './TrafficLight.module.css';

interface TrafficLightProps {
  tone: 'close' | 'minimize' | 'zoom';
  /** Reserve the space only; macOS paints the real light on top. */
  ghost?: boolean;
}

export function TrafficLight({ tone, ghost }: TrafficLightProps) {
  return (
    <span
      className={
        ghost
          ? `${styles.light} ${styles.ghost}`
          : `${styles.light} ${styles[tone]}`
      }
      aria-hidden="true"
    />
  );
}
