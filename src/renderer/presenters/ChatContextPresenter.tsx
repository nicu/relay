import type { StatusKind } from '../../shared/workflow';
import { Text, ToneIcon, ToolButton } from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './ChatContextPresenter.module.css';

const CONTEXT_ICONS = {
  issue: 'board',
  issues: 'list',
  project: 'board',
  rule: 'rule',
  release: 'release',
} as const;

/**
 * A new chat's context over its ask box (`PAY-12 Fix the login`, a
 * project's, a rule's or a release's name, `PAY-1, PAY-4 and PAY-9` for
 * several rows): what its first question starts it about; × takes it off.
 */
export function ChatContextPresenter({
  issueKey,
  type,
  status,
  label,
  kind,
  onRemove,
}: {
  /** An issue's or an epic's key; none for anything else. */
  issueKey?: string;
  type?: IssueTypeView;
  status?: StatusKind;
  /** The issue's summary, the project's, the rule's or the release's name, or the rows. */
  label?: string;
  kind: 'issue' | 'issues' | 'project' | 'rule' | 'release';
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
        <ToneIcon name={CONTEXT_ICONS[kind]} tone="faint" size="sm" />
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
