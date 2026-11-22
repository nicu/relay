import type { EpicTone, IssueTypeKind } from '../../shared/workflow';
import { Icon, type IconSize } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './IssueTypeIcon.module.css';

/**
 * An issue type's glyph in its identity colour: ⚡ epic, bug, story, task,
 * subtask. An epic can take its own identity colour (`tone`) instead, so it
 * matches its swatch elsewhere. `label` (the type's name) is its tooltip.
 * `tile` sets it on a tinted square beside a page title (the epic page).
 */
export function IssueTypeIcon({
  testId,
  kind,
  label,
  tone,
  size = 'row',
  tile,
}: {
  testId?: TestId;
  kind: IssueTypeKind;
  label: string;
  tone?: EpicTone;
  size?: IconSize;
  tile?: boolean;
}) {
  return (
    <span
      {...testAttrs(testId, 'issue-type-icon')}
      data-issue-type={kind}
      className={`${styles.icon} ${tone ? styles[`epic${tone}`] : styles[kind]} ${tile ? styles.tile : ''}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon name={`type-${kind}`} size={size} />
    </span>
  );
}

/**
 * The empty room of a row's type glyph: what a row under another stands in
 * for its parent's glyph, so its own lines up under the parent's key.
 */
export function IssueTypeSlot() {
  return <span className={styles.slot} aria-hidden="true" />;
}
