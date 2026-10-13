import type { EpicTone, IssueTypeKind } from '../../shared/workflow';
import { Icon, type IconSize } from './Icon';
import styles from './IssueTypeIcon.module.css';

/**
 * An issue type's glyph in its identity colour: ⚡ epic, bug, story, task,
 * subtask. An epic can take its own identity colour (`tone`) instead, so it
 * matches its swatch elsewhere. `label` (the type's name) is its tooltip.
 */
export function IssueTypeIcon({
  kind,
  label,
  tone,
  size = 'row',
}: {
  kind: IssueTypeKind;
  label: string;
  tone?: EpicTone;
  size?: IconSize;
}) {
  return (
    <span
      className={`${styles.icon} ${tone ? styles[`epic${tone}`] : styles[kind]}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon name={`type-${kind}`} size={size} />
    </span>
  );
}
