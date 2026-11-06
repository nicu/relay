import { Icon } from './Icon';
import styles from './Disclosure.module.css';

/** Chevron that points right when collapsed and down when expanded. */
export function Disclosure({ expanded }: { expanded: boolean }) {
  return (
    <span
      className={
        expanded ? `${styles.disclosure} ${styles.open}` : styles.disclosure
      }
      aria-hidden="true"
    >
      <Icon name="chevron" size="disclosure" />
    </span>
  );
}
