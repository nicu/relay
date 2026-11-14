import {
  Avatar,
  Button,
  IssueLink,
  MarkedText,
  StatusIcon,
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
  onLinkDuplicate: (key: string) => void;
}

/**
 * Triage's Suggested block, over the issue (docs/plans/triage-suggestions.md):
 * `✦ Suggested · from links, code and history`, a row per suggestion
 * (`Epic · Refunds v2`, its evidence, Accept and Dismiss), then the issues
 * with the same words, a search with Link as duplicate, never a verdict.
 */
export function TriageSuggestionsPresenter({
  view,
  linkFor,
  shortcuts,
  onAccept,
  onDismiss,
  onLinkDuplicate,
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
                Same words
              </Text>
              <Text testId="triage-same-words-note" variant="detailFaint">
                a search, not a verdict
              </Text>
            </div>
            {view.sameWords.map((hit) => (
              <div
                key={hit.key}
                className={styles.hit}
                {...testAttrs({
                  id: 'triage-same-words-hit',
                  'data-issue-key': hit.key,
                })}
              >
                <StatusIcon
                  testId="triage-same-words-status"
                  kind={hit.status}
                  label={hit.statusName}
                />
                <IssueLink
                  testId="triage-same-words-key"
                  issueKey={hit.key}
                  {...linkFor(hit.key)}
                />
                <span className={styles.title}>
                  <MarkedText
                    testId="triage-same-words-summary"
                    runs={hit.runs}
                  />
                </span>
                <Button
                  testId="triage-link-duplicate"
                  size="xs"
                  onClick={() => onLinkDuplicate(hit.key)}
                >
                  Link as duplicate
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </SuggestionBlock>
  );
}
