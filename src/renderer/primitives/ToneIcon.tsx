import { Icon, type IconName, type IconSize } from './Icon';
import styles from './ToneIcon.module.css';

export type IconTone = 'sel' | 'turn' | 'ok' | 'bad' | 'rev' | 'info' | 'faint';

/** An icon in one of the meaning colours (why an inbox item is there). */
export function ToneIcon({
  name,
  tone,
  size = 'md',
}: {
  name: IconName;
  tone: IconTone;
  size?: IconSize;
}) {
  return (
    <span className={`${styles.icon} ${styles[tone]}`}>
      <Icon name={name} size={size} />
    </span>
  );
}
