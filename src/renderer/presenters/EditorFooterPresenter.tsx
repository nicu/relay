import type { ReactNode } from 'react';
import { Button, Divider } from '../primitives';
import styles from './EditorFooterPresenter.module.css';

export interface EditorFooterAction {
  label: string;
  shortcut?: string;
  onClick: () => void;
}

/**
 * An editor panel's footer: the leading action (Delete, Reset to default) …
 * the secondary one, when given (Duplicate); while edited, `Restore` (when
 * given) and `Save ⌘S` too, and the secondary one steps back. `question`
 * (the stored-changes question) sits above Save while edited.
 */
export function EditorFooterPresenter({
  lead,
  secondary,
  unsaved,
  saveShortcut,
  onSave,
  onRestore,
  question,
}: {
  lead: EditorFooterAction;
  secondary?: EditorFooterAction;
  /** Edits not saved yet: Save (and Restore) show. */
  unsaved: boolean;
  saveShortcut?: string;
  onSave: () => void;
  onRestore?: () => void;
  /** Asked at Save: `SaveImpactPresenter`, when something would move. */
  question?: ReactNode;
}) {
  return (
    <>
      <Divider />
      {unsaved && question && <div className={styles.question}>{question}</div>}
      <div className={styles.footer}>
        <Button
          testId="editor-footer-lead"
          variant="flat"
          shortcut={lead.shortcut}
          onClick={lead.onClick}
        >
          {lead.label}
        </Button>
        <span className={styles.start} />
        {secondary && (
          <Button
            testId="editor-footer-secondary"
            variant={unsaved ? 'flat' : 'default'}
            shortcut={secondary.shortcut}
            onClick={secondary.onClick}
          >
            {secondary.label}
          </Button>
        )}
        {unsaved && (
          <>
            {onRestore && (
              <Button
                testId="editor-footer-restore"
                variant="flat"
                onClick={onRestore}
              >
                Restore
              </Button>
            )}
            <Button
              testId="editor-footer-save"
              variant="primary"
              shortcut={saveShortcut}
              onClick={onSave}
            >
              Save
            </Button>
          </>
        )}
      </div>
    </>
  );
}
