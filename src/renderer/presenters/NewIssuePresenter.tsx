import type { ReactElement, ReactNode, Ref } from 'react';
import { Button, Dialog, Text, TextField, type IconName } from '../primitives';
import styles from './NewIssuePresenter.module.css';

/** One of the form's pickers: what it shows, and its menu button. */
export interface NewIssuePick {
  label: string;
  value: string;
  /** What the value is drawn with elsewhere: its type icon, face, dot. */
  lead?: IconName | ReactElement;
  open: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onOpen: () => void;
}

/**
 * New issue: project, type, epic, assignee, priority, labels and release
 * pickers, the title and the description (a rich text editor); Create saves
 * (⌘↵ in any field), Save as draft keeps it here until it's published (⇧⌘↵).
 */
export function NewIssuePresenter({
  project,
  type,
  epic,
  assignee,
  priority,
  labels,
  release,
  summary,
  description,
  error,
  createShortcut,
  draftShortcut,
  canCreate,
  onSummary,
  onCreate,
  onDraft,
  onCancel,
}: {
  project: NewIssuePick;
  type: NewIssuePick;
  /** Absent when the project has no epics the app knows. */
  epic?: NewIssuePick;
  assignee: NewIssuePick;
  priority: NewIssuePick;
  labels: NewIssuePick;
  /** Absent when the project has no unreleased versions the app knows. */
  release?: NewIssuePick;
  summary: string;
  /** A `RichTextEditor`. */
  description: ReactNode;
  error?: string;
  createShortcut?: string;
  draftShortcut?: string;
  canCreate: boolean;
  onSummary: (summary: string) => void;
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
      lead={p.lead}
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
          {pick(assignee, 'new-issue-assignee')}
          {pick(priority, 'new-issue-priority')}
          {pick(labels, 'new-issue-labels')}
          {release && pick(release, 'new-issue-release')}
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
