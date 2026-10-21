import {
  Button,
  ChatDivider,
  Checkbox,
  Note,
  OutcomeRow,
  RuleSentence,
  RuleToken,
  SuggestionBlock,
  Text,
  ToneIcon,
} from '../primitives';
import type { RuleCardView } from '../view/ruleCardShape';
import styles from './RuleCardPresenter.module.css';

interface RuleCardPresenterProps {
  view: RuleCardView;
  /** The stored-changes question's answer (Apply to these). */
  apply: boolean;
  onApplyChange: (apply: boolean) => void;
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
 * Rule tools): `✦ Rule proposed · name`, the rule as a sentence, what the
 * check found, the examples as ✓ / ✗ lines, the stored-changes question
 * when something would move, then Create rule, Edit… and Dismiss. Created
 * or dismissed, it folds to one system line (`✓ Created “…” · Open rule`,
 * `↶ Rule dismissed · Restore`).
 */
export function RuleCardPresenter({
  view,
  apply,
  onApplyChange,
  onCreate,
  onEdit,
  onDismiss,
  onOpen,
  onRestore,
}: RuleCardPresenterProps) {
  if (view.state === 'created') {
    return (
      <ChatDivider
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
        icon="undo"
        action={{ label: 'Restore', onClick: onRestore }}
      >
        Rule dismissed
      </ChatDivider>
    );
  }
  return (
    <SuggestionBlock
      title={view.title}
      meta={view.name}
      note="Nothing changes until you create it"
      actions={
        <>
          <Button variant="primary" size="xs" onClick={onCreate}>
            {view.createLabel}
          </Button>
          <Button size="xs" onClick={onEdit}>
            Edit…
          </Button>
          <Button size="xs" variant="flat" onClick={onDismiss}>
            Dismiss
          </Button>
        </>
      }
    >
      <div className={styles.card}>
        <RuleSentence>
          {view.tokens.map((token, index) => (
            <RuleToken key={index} kind={token.kind}>
              {token.text}
            </RuleToken>
          ))}
        </RuleSentence>
        {view.findings.map((finding, index) => (
          <Note key={index} icon={finding.tone === 'warn' ? 'warning' : 'info'}>
            {finding.text}
          </Note>
        ))}
        {view.examples.length > 0 && (
          <div className={styles.examples}>
            {view.examples.map((example, index) => (
              <OutcomeRow
                key={index}
                lead={
                  <ToneIcon
                    name={example.matched ? 'check' : 'close'}
                    tone={example.matched ? 'ok' : 'faint'}
                    size="sm"
                  />
                }
                end={example.level}
              >
                {example.text}
              </OutcomeRow>
            ))}
          </div>
        )}
        {view.impact && (
          <div className={styles.question}>
            <Text variant="detail">{view.impact}</Text>
            <Checkbox checked={apply} onChange={onApplyChange}>
              Apply to these
            </Checkbox>
          </div>
        )}
      </div>
    </SuggestionBlock>
  );
}
