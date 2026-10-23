import styles from './WeightPill.module.css';

/**
 * What a signal weighed toward a draft (`×1`, `×0.5`): accent when full,
 * quieter as it fades.
 */
export function WeightPill({ weight }: { weight: number }) {
  const tier =
    weight >= 1 ? styles.full : weight >= 0.5 ? styles.half : styles.faded;
  return (
    <span className={`${styles.pill} ${tier}`} title="Weight">
      ×{Number(weight.toFixed(3))}
    </span>
  );
}
