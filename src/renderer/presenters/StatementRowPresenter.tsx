import { ListRow, QuoteText, Text, type TestId } from '../primitives';
import type { StatementRowView } from '../view-models/knowledge';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import { SourceChipPresenter } from './SourceChipPresenter';
import styles from './StatementRowPresenter.module.css';

/**
 * A statement on a concept's Now tab: the sentence word for word and when
 * it holds (`since 2.3.0 · Sep 18`), then its status, modality and source.
 */
export function StatementRowPresenter({
  testId,
  statement,
  selected,
  focused,
  onOpenSource,
}: {
  testId?: TestId;
  statement: StatementRowView;
  selected: boolean;
  focused: boolean;
  onOpenSource?: () => void;
}) {
  return (
    <ListRow
      testId={testId ?? { id: 'statement-row', 'data-statement': statement.id }}
      tone="entry"
      selected={selected}
      focused={focused}
    >
      <div className={styles.statement}>
        <div className={styles.line}>
          <span className={styles.sentence}>
            <QuoteText
              testId="statement-row-sentence"
              runs={[{ text: statement.sentence, hit: false }]}
            />
          </span>
          <Text testId="statement-row-when" variant="age">
            {statement.when}
          </Text>
        </div>
        <div className={styles.meta}>
          <KnowledgeTagPresenter
            testId="statement-row-status"
            tag={statement.tag}
          />
          {statement.kind && (
            <Text testId="statement-row-kind" variant="meta">
              {statement.kind}
            </Text>
          )}
          <Text testId="statement-row-modality" variant="meta">
            {statement.modality}
          </Text>
          <SourceChipPresenter
            icon={statement.sourceIcon}
            label={statement.sourceLabel}
            onOpen={statement.openable ? onOpenSource : undefined}
          />
        </div>
      </div>
    </ListRow>
  );
}
