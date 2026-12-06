import { Button, Notice, Text } from '../primitives';
import type { ApprovalView } from '../view-models/conversationEntries';
import styles from './RepoQuestionPresenter.module.css';

/**
 * What the answering agent asks before it acts (docs/assistant.md ›
 * Approvals): who asks and what, the command or files as code, its reason,
 * then Allow, Allow for this chat, Deny. Laid out as a repository question
 * whose controls go under it.
 */
export function ApprovalPresenter({
  view,
  onAllow,
  onAllowChat,
  onDeny,
}: {
  view: ApprovalView;
  onAllow: () => void;
  onAllowChat: () => void;
  onDeny: () => void;
}) {
  return (
    <div className={styles.question}>
      <Notice testId="approval" icon="warning" tone="warning">
        {view.heading}
      </Notice>
      {view.detail && (
        <Text testId="approval-detail" variant="code" as="p">
          {view.detail}
        </Text>
      )}
      {view.reason && (
        <Text testId="approval-reason" variant="meta" as="p">
          {view.reason}
        </Text>
      )}
      <span className={styles.controls}>
        <Button
          testId="approval-allow"
          variant="primary"
          size="xs"
          onClick={onAllow}
        >
          Allow
        </Button>
        <Button
          testId="approval-allow-chat"
          variant="flat"
          size="xs"
          onClick={onAllowChat}
        >
          Allow for this chat
        </Button>
        <Button
          testId="approval-deny"
          variant="flat"
          size="xs"
          onClick={onDeny}
        >
          Deny
        </Button>
      </span>
    </div>
  );
}
