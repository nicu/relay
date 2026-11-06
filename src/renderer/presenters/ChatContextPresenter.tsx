import type { StatusKind } from '../../shared/workflow';
import { Text, ToneIcon, ToolButton } from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './ChatContextPresenter.module.css';

/**
 * A new chat's context over its ask box (`PAY-12 Fix the login`, a
 * project's or a rule's name): what its first question starts it about;
 * × takes it off.
 */
export function ChatContextPresenter({
  issueKey,
  type,
  status,
  label,
  kind,
  onRemove,
}: {
  /** An issue's or an epic's key; none for a project or a rule. */
  issueKey?: string;
  type?: IssueTypeView;
  status?: StatusKind;
  /** The issue's summary, or the project's or the rule's name. */
  label?: string;
  kind: 'issue' | 'project' | 'rule';
  /** × : the chat starts about nothing in particular. */
  onRemove: () => void;
}) {
  return (
    <div
      data-testid="chat-context"
      data-context={issueKey ?? label}
      className={styles.context}
      title="Added to the chat when you ask"
    >
      {issueKey ? (
        <IssueKeyPresenter
          testId="chat-context-key"
          issueKey={issueKey}
          type={type}
          status={status}
        />
      ) : (
        <ToneIcon
          name={kind === 'rule' ? 'rule' : 'board'}
          tone="faint"
          size="sm"
        />
      )}
      {label && (
        <span className={styles.label}>
          <Text testId="chat-context-label" variant="meta" truncate>
            {label}
          </Text>
        </span>
      )}
      <ToolButton
        testId="chat-context-remove"
        size="sm"
        icon="close"
        label="Remove context"
        onClick={onRemove}
      />
    </div>
  );
}
