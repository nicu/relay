import { ListRow, QuoteText, Text, type TestId } from '../primitives';
import type { CodeRowView } from '../view-models/knowledge';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import { SourceChipPresenter } from './SourceChipPresenter';
import styles from './CodeEvidenceRowPresenter.module.css';

/**
 * What the code does, on a concept's Now and Code tabs: the line as Relay
 * read it (`calls sendPaymentReceipt()`), where it is, and its kind.
 */
export function CodeEvidenceRowPresenter({
  testId,
  code,
  selected,
  focused,
  onOpenSource,
}: {
  testId?: TestId;
  code: CodeRowView;
  selected: boolean;
  focused: boolean;
  onOpenSource?: () => void;
}) {
  return (
    <ListRow
      testId={testId ?? { id: 'code-row', 'data-code': code.id }}
      tone="entry"
      selected={selected}
      focused={focused}
    >
      <div className={styles.code}>
        <QuoteText
          testId="code-row-text"
          runs={[{ text: code.text, hit: false }]}
          mono
        />
        <div className={styles.meta}>
          <KnowledgeTagPresenter testId="code-row-status" tag={code.tag} />
          <Text testId="code-row-kind" variant="meta">
            {code.kind}
          </Text>
          <Text testId="code-row-where" variant="mono">
            {code.where}
          </Text>
          <SourceChipPresenter
            icon={code.sourceIcon}
            label={code.sourceLabel}
            onOpen={code.openable ? onOpenSource : undefined}
          />
        </div>
      </div>
    </ListRow>
  );
}
