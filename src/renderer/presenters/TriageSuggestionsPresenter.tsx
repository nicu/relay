import type { ReactNode } from 'react';
import {
  Avatar,
  Button,
  SuggestionBlock,
  Text,
  testAttrs,
  type IssueLinkActions,
} from '../primitives';
import type {
  TriageBlockView,
  TriageSuggestionRow,
} from '../view-models/triageSuggestions';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import styles from './TriageSuggestionsPresenter.module.css';

interface TriageSuggestionsPresenterProps {
  view: TriageBlockView;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The key that accepts each kind (⇧⌥E, ⇧⌥O). */
  shortcuts: Partial<Record<TriageSuggestionRow['kind'], string>>;
  onAccept: (row: TriageSuggestionRow) => void;
  onDismiss: (row: TriageSuggestionRow) => void;
  /** The issues with the same words: a list of issue rows (`RailListContainer`). */
  sameWords: ReactNode;
}

/**
 * Triage's Suggested block, over the issue (docs/plans/triage-suggestions.md):
 * `✦ Suggested · from links, code and history`, a row per suggestion
 * (`Epic · Refunds v2`, its evidence, Accept and Dismiss), then the issues
 * with the same words as issue rows, a search, never a verdict: Link as
 * duplicate on the row under the cursor and in its menu.
 */
export function TriageSuggestionsPresenter({
  view,
  linkFor,
  shortcuts,
  onAccept,
  onDismiss,
  sameWords,
}: TriageSuggestionsPresenterProps) {
  return (
    <SuggestionBlock
      testId="triage-suggestions"
      title="Suggested"
      meta="from links, code and history"
      note="Dismissed suggestions don’t return"
    >
      <div className={styles.block}>
        {view.rows.map((row) => (
          <div
            key={row.kind}
            className={styles.suggestion}
            {...testAttrs({ id: 'triage-suggestion', 'data-kind': row.kind })}
          >
            <div className={styles.line}>
              {row.person && (
                <Avatar
                  testId="triage-suggestion-avatar"
                  name={row.person.name}
                  src={row.person.avatarUrl}
                  size="sm"
                />
              )}
              <span className={styles.title}>
                <Text
                  testId="triage-suggestion-title"
                  variant="rowTitle"
                  truncate
                >
                  {row.title}
                </Text>
              </span>
              <Button
                testId="triage-suggestion-accept"
                variant="primary"
                size="xs"
                shortcut={shortcuts[row.kind]}
                onClick={() => onAccept(row)}
              >
                Accept
              </Button>
              <Button
                testId="triage-suggestion-dismiss"
                variant="flat"
                size="xs"
                onClick={() => onDismiss(row)}
              >
                Dismiss
              </Button>
            </div>
            {row.evidence.map((text) => (
              <Text
                key={text}
                testId="triage-suggestion-evidence"
                variant="detailMuted"
              >
                <LinkedTextPresenter text={text} linkFor={linkFor} />
              </Text>
            ))}
          </div>
        ))}
        {view.sameWords.length > 0 && (
          <div
            className={styles.suggestion}
            {...testAttrs('triage-same-words')}
          >
            <div className={styles.line}>
              <Text testId="triage-same-words-title" variant="rowTitle">
                Similar issues
              </Text>
              <Text testId="triage-same-words-note" variant="detailFaint">
                a search, not a verdict
              </Text>
            </div>
            {sameWords}
          </div>
        )}
      </div>
    </SuggestionBlock>
  );
}
