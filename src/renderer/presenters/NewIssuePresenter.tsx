import type { ReactNode, Ref } from 'react';
import { Button, Checkbox, Dialog, Text, TextField } from '../primitives';
import styles from './NewIssuePresenter.module.css';

/** One of the form's pickers: what it shows, and its menu button. */
export interface NewIssuePick {
  label: string;
  value: string;
  open: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onOpen: () => void;
}

/**
 * New issue: project, type and epic pickers, the title, the description
 * (a rich text editor) and "Assign to me"; Create saves (⌘↵ in any field),
 * Save as draft keeps it here until it's published (⇧⌘↵).
 */
export function NewIssuePresenter({
  project,
  type,
  epic,
  summary,
  description,
  assignToMe,
  error,
  createShortcut,
  draftShortcut,
  canCreate,
  onSummary,
  onAssignToMe,
  onCreate,
  onDraft,
  onCancel,
}: {
  project: NewIssuePick;
  type: NewIssuePick;
  /** Absent when the project has no epics the app knows. */
  epic?: NewIssuePick;
  summary: string;
  /** A `RichTextEditor`. */
  description: ReactNode;
  assignToMe: boolean;
  error?: string;
  createShortcut?: string;
  draftShortcut?: string;
  canCreate: boolean;
  onSummary: (summary: string) => void;
  onAssignToMe: (assign: boolean) => void;
  onCreate: () => void;
  /** Save as draft: made here, in Jira only once published. */
  onDraft: () => void;
  onCancel: () => void;
}) {
  const pick = (p: NewIssuePick, testId: string) => (
    <Button
      testId={testId}
      size="control"
      variant="pick"
      label={`${p.label}: ${p.value}`}
      buttonRef={p.buttonRef}
      expanded={p.open}
      onClick={p.onOpen}
    >
      {p.value}
    </Button>
  );
  return (
    <Dialog
      testId="new-issue"
      title="New issue"
      onDismiss={onCancel}
      footer={
        <>
          <span className={styles.start}>
            <Checkbox
              testId="new-issue-assign-to-me"
              checked={assignToMe}
              onChange={onAssignToMe}
            >
              Assign to me
            </Checkbox>
          </span>
          <Button testId="new-issue-cancel" variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            testId="new-issue-draft"
            shortcut={draftShortcut}
            disabled={!canCreate}
            onClick={onDraft}
          >
            Save as draft
          </Button>
          <Button
            testId="new-issue-create"
            variant="primary"
            shortcut={createShortcut}
            disabled={!canCreate}
            onClick={onCreate}
          >
            Create
          </Button>
        </>
      }
    >
      <div
        className={styles.form}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            if (event.shiftKey) onDraft();
            else onCreate();
          }
        }}
      >
        <div className={styles.picks}>
          {pick(project, 'new-issue-project')}
          {pick(type, 'new-issue-type')}
          {epic && pick(epic, 'new-issue-epic')}
        </div>
        <TextField
          testId="new-issue-summary"
          label="Title"
          value={summary}
          placeholder="What needs doing"
          autoFocus
          onChange={onSummary}
        />
        {description}
        {error && (
          <Text testId="new-issue-error" variant="error">
            {error}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
