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
 * An editor panel's header (the Rules page's, Skills', Playbooks'), a
 * switched panel's two rows: the side panel's switch (`Rule · ✦ Assistant`;
 * without it `≡ Rule`) and `Saved`; under it the toolbar row: the leading
 * action (Delete, Reset to default), the secondary one (Duplicate) and,
 * while edited, Restore and `Save ⌘S`. `question` (the stored-changes
 * question) sits under the toolbar while edited.
 */
export function EditorHeaderPresenter({
  icon,
  title,
  saved,
  sideSwitch,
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
  sideSwitch?: ReactNode;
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
        tabs={sideSwitch || undefined}
        actions={
          saved && (
            <Text testId="editor-header-saved" variant="status">
              Saved
            </Text>
          )
        }
      >
        {!sideSwitch && (
          <>
            <Icon name={icon} size="header" />
            <Text testId="editor-header-title" variant="windowTitle">
              {title}
            </Text>
          </>
        )}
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
