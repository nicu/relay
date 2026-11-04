import {
  CiteMark,
  ListRow,
  QuoteText,
  Text,
  testAttrs,
  type TestId,
} from '../primitives';
import type { CitedView } from '../view-models/knowledge';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import { SourceChipPresenter } from './SourceChipPresenter';
import styles from './CitedRowPresenter.module.css';

/**
 * One cited piece of evidence: its number, the quote with the question's
 * words marked, then its status, source, author, date and release. In a
 * list it sits on a row (`row`); in an answer, on its own.
 */
export function CitedRowPresenter({
  testId,
  cited,
  side,
  row,
  onOpen,
  onOpenSource,
}: {
  testId?: TestId;
  cited: CitedView;
  /** A conflict's side: `A` or `B`, before the quote. */
  side?: string;
  /** On a list's row, with its selection and cursor. */
  row?: { selected: boolean; focused: boolean };
  /** Shows it in the side panel. */
  onOpen?: () => void;
  onOpenSource?: () => void;
}) {
  const target = testId ?? {
    id: 'cited-row',
    'data-n': cited.n,
    'data-evidence': cited.id,
  };
  const body = (
    <div className={styles.cited}>
      <div className={styles.quote}>
        {side && (
          <Text testId="cited-row-side" variant="label">
            {side}
          </Text>
        )}
        <CiteMark n={cited.n} label={cited.sourceLabel} onOpen={onOpen} />
        <QuoteText testId="cited-row-quote" runs={cited.runs} />
      </div>
      <div className={styles.meta}>
        <KnowledgeTagPresenter testId="cited-row-status" tag={cited.tag} />
        <SourceChipPresenter
          icon={cited.sourceIcon}
          label={cited.sourceLabel}
          onOpen={cited.openable ? onOpenSource : undefined}
        />
        <Text testId="cited-row-meta" variant="age">
          {cited.meta}
        </Text>
      </div>
    </div>
  );
  if (row) {
    return (
      <ListRow
        testId={target}
        tone="entry"
        selected={row.selected}
        focused={row.focused}
      >
        {body}
      </ListRow>
    );
  }
  return (
    <div {...testAttrs(target)} className={styles.bare}>
      {body}
    </div>
  );
}
