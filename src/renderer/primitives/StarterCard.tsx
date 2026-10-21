import { Icon, type IconName } from './Icon';
import styles from './StarterCard.module.css';

/**
 * A recipe to start a chat with (the Assistant page's new chat): its icon
 * in the accent and name, then what it does in a line. Runs at once.
 */
export function StarterCard({
  icon = 'sparkle',
  title,
  detail,
  onClick,
}: {
  icon?: IconName;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.card}
      data-icon={icon}
      onClick={onClick}
    >
      <span className={styles.title}>
        <span className={styles.mark}>
          <Icon name={icon} size="sm" />
        </span>
        {title}
      </span>
      <span className={styles.detail}>{detail}</span>
    </button>
  );
}

/** The Assistant's mark on a tinted square, over an empty chat. */
export function StarterMark() {
  return (
    <span className={styles.tile} aria-hidden="true">
      <Icon name="sparkle" size="lg" />
    </span>
  );
}
