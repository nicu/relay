import type { ReactNode } from 'react';
import {
  Button,
  GhostButton,
  HeaderBar,
  Icon,
  Text,
  type IconName,
} from '../primitives';
import styles from './EditorHeaderPresenter.module.css';

export interface EditorAction {
  label: string;
  icon?: IconName;
  shortcut?: string;
  onClick: () => void;
}

/**
 * An editor panel's header (the Rules page's, Skills', Playbooks'), two
 * rows: `≡ Rule` and `Saved`; under it the toolbar row: the leading
 * action (Delete, Reset to default), the secondary one (Duplicate) and,
 * while edited, Restore and `Save ⌘S`. `question` (the stored-changes
 * question) sits under the toolbar while edited.
 */
export function EditorHeaderPresenter({
  icon,
  title,
  saved,
  lead,
  secondary,
  unsaved,
  saveShortcut,
  onSave,
  onRestore,
  question,
}: {
  icon: IconName;
  title: string;
  saved: boolean;
  lead: EditorAction;
  secondary?: EditorAction;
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
      <HeaderBar
        testId="editor-header"
        dense
        controls
        actions={
          saved && (
            <Text testId="editor-header-saved" variant="status">
              Saved
            </Text>
          )
        }
      >
        <Icon name={icon} size="sm" />
        <Text testId="editor-header-title" variant="windowTitle">
          {title}
        </Text>
      </HeaderBar>
      <HeaderBar
        testId="editor-toolbar"
        toolbar
        controls
        actions={
          <>
            <GhostButton
              testId="editor-toolbar-lead"
              icon={lead.icon}
              label={lead.label}
              shortcut={lead.shortcut}
              onClick={lead.onClick}
            />
            {secondary && (
              <GhostButton
                testId="editor-toolbar-secondary"
                icon={secondary.icon}
                label={secondary.label}
                shortcut={secondary.shortcut}
                onClick={secondary.onClick}
              />
            )}
            {unsaved && onRestore && (
              <GhostButton
                testId="editor-toolbar-restore"
                icon="undo"
                label="Restore"
                onClick={onRestore}
              />
            )}
            {unsaved && (
              <Button
                testId="editor-toolbar-save"
                variant="primary"
                shortcut={saveShortcut}
                onClick={onSave}
              >
                Save
              </Button>
            )}
          </>
        }
      />
      {unsaved && question && <div className={styles.question}>{question}</div>}
    </>
  );
}
