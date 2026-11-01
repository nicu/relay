import { Icon, type IconName } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './StarterCard.module.css';

/**
 * A recipe to start a chat with (the Assistant page's new chat): its icon
 * in the accent and name, then what it does in a line. Runs at once.
 */
export function StarterCard({
  testId,
  icon = 'sparkle',
  title,
  detail,
  onClick,
}: {
  testId?: TestId;
  icon?: IconName;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  const target = testId ?? deriveTestId('starter-card', title);
  return (
    <button
      {...testAttrs(target)}
      type="button"
      className={styles.card}
      data-icon={icon}
      onClick={onClick}
    >
      <span {...testAttrs(testPart(target, 'title'))} className={styles.title}>
        <span className={styles.mark}>
          <Icon name={icon} size="sm" />
        </span>
        {title}
      </span>
      <span
        {...testAttrs(testPart(target, 'detail'))}
        className={styles.detail}
      >
        {detail}
      </span>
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
