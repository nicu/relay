import type { SourceTone } from '../../shared/activity';
import { ListRow, SourceIcon, Text, type IconName } from '../primitives';
import styles from './SignalRowPresenter.module.css';

/**
 * One signal in a list, as My work draws an issue: its kind's icon in its
 * source's hue, what it was, and its time (a commit's with its short sha)
 * in mono at the end, so rows line up.
 */
export function SignalRowPresenter({
  icon,
  tone,
  label,
  meta,
  title,
  selected,
  focused,
}: {
  icon: IconName;
  tone: SourceTone;
  label: string;
  /** `15:02`, a commit's `15:02 · a93dcf8`. */
  meta: string;
  /** What opening it does (`Open commit in browser`). */
  title: string;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow testId="signal-row" selected={selected} focused={focused}>
      <SourceIcon name={icon} tone={tone} />
      <span className={styles.label} title={title}>
        <Text testId="signal-row-label" variant="rowTitle" truncate>
          {label}
        </Text>
      </span>
      <Text testId="signal-row-meta" variant="hourLabel">
        {meta}
      </Text>
    </ListRow>
  );
}
