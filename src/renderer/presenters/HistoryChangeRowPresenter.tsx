import type { DiffRun } from '../../shared/text-diff';
import {
  DiffText,
  ListRow,
  StatePill,
  Text,
  type IconName,
  type TestId,
} from '../primitives';
import type { TagTone } from '../view-models/knowledge';
import { SourceChipPresenter } from './SourceChipPresenter';
import styles from './HistoryChangeRowPresenter.module.css';

/**
 * One change in a History: `+` started, `~` changed (~~before~~ → after),
 * `−` ended, planned or moved, each mark with its word for assistive tech
 * and its tooltip; then its source.
 */
export function HistoryChangeRowPresenter({
  testId,
  mark,
  text,
  diff,
  sourceIcon,
  sourceLabel,
  selected,
  focused,
  onOpenSource,
}: {
  testId?: TestId;
  mark: { mark: string; label: string; tone: TagTone };
  text: string;
  /** For a change: the old words struck through, then the new. */
  diff?: DiffRun[];
  sourceIcon: IconName;
  sourceLabel: string;
  selected: boolean;
  focused: boolean;
  onOpenSource?: () => void;
}) {
  return (
    <ListRow
      testId={testId ?? { id: 'history-change', 'data-change': mark.label }}
      tone="entry"
      selected={selected}
      focused={focused}
    >
      <div className={styles.change}>
        <span
          className={styles.mark}
          title={mark.label}
          aria-label={mark.label}
          role="img"
        >
          <StatePill testId="history-change-mark" tone={mark.tone}>
            {mark.mark}
          </StatePill>
        </span>
        <span className={styles.text}>
          <Text testId="history-change-text" variant="body">
            {diff ? <DiffText runs={diff} /> : text}
          </Text>
        </span>
        <SourceChipPresenter
          icon={sourceIcon}
          label={sourceLabel}
          onOpen={onOpenSource}
        />
      </div>
    </ListRow>
  );
}
