import type { SourceTone } from '../../shared/activity';
import { Icon, type IconName, type IconSize } from './Icon';
import { sourceHue } from './sourceHue';
import styles from './SourceIcon.module.css';

/** An icon in its source's hue (Jira's, a repository's): a signal's kind. */
export function SourceIcon({
  name,
  tone,
  size = 'sm',
}: {
  name: IconName;
  tone: SourceTone;
  size?: IconSize;
}) {
  return (
    <span
      className={styles.icon}
      style={{ ['--source-hue' as string]: sourceHue(tone) }}
    >
      <Icon name={name} size={size} />
    </span>
  );
}
