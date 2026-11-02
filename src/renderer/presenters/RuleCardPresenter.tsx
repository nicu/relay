import type { ReactNode } from 'react';
import {
  Button,
  ChatDivider,
  Note,
  RuleSentence,
  RuleToken,
  SuggestionBlock,
} from '../primitives';
import type { RuleCardView } from '../view-models/ruleCard';
import styles from './RuleCardPresenter.module.css';

interface RuleCardPresenterProps {
  view: RuleCardView;
  /** The stored-changes question (`SaveImpactPresenter`), when something would move. */
  question?: ReactNode;
  onCreate: () => void;
  onEdit: () => void;
  onDismiss: () => void;
  /** Created: opens the rule on the Rules page. */
  onOpen: () => void;
  /** Dismissed: the card again. */
  onRestore: () => void;
}

/**
 * A rule the Assistant proposed, under its answer (docs/assistant.md ›
 * Rule tools): `✦ Rule proposed · name`, the rule as a sentence, the
 * check's heads-up (as the editor words it), the stored-changes question
 * when something would move, then Create rule, Edit… and Dismiss. Created
 * or dismissed, it folds to one system line (`✓ Created “…” · Open rule`,
 * `↶ Rule dismissed · Restore`).
 */
export function RuleCardPresenter({
  view,
  question,
  onCreate,
  onEdit,
  onDismiss,
  onOpen,
  onRestore,
}: RuleCardPresenterProps) {
  if (view.state === 'created') {
    return (
      <ChatDivider
        testId="rule-card-created"
        icon="check-circle"
        tone="ok"
        action={{ label: 'Open rule', onClick: onOpen }}
      >
        {view.outcome}
      </ChatDivider>
    );
  }
  if (view.state === 'dismissed') {
    return (
      <ChatDivider
        testId="rule-card-dismissed"
        icon="undo"
        action={{ label: 'Restore', onClick: onRestore }}
      >
        Rule dismissed
      </ChatDivider>
    );
  }
  return (
    <SuggestionBlock
      testId="rule-card"
      title={view.title}
      meta={view.name}
      note="Nothing changes until you create it"
      actions={
        <>
          <Button
            testId="rule-card-create"
            variant="primary"
            size="xs"
            onClick={onCreate}
          >
            {view.createLabel}
          </Button>
          <Button testId="rule-card-edit" size="xs" onClick={onEdit}>
            Edit…
          </Button>
          <Button
            testId="rule-card-dismiss"
            size="xs"
            variant="flat"
            onClick={onDismiss}
          >
            Dismiss
          </Button>
        </>
      }
    >
      <div className={styles.card}>
        <RuleSentence>
          {view.tokens.map((token, index) => (
            <RuleToken
              testId={{ id: 'rule-token', 'data-kind': token.kind }}
              key={index}
              kind={token.kind}
            >
              {token.text}
            </RuleToken>
          ))}
        </RuleSentence>
        {view.findings.map((finding, index) => (
          <Note testId="rule-card-finding" key={index} icon={finding.tone}>
            {finding.text}
          </Note>
        ))}
        {question && <div className={styles.question}>{question}</div>}
      </div>
    </SuggestionBlock>
  );
}
