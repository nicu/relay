import type { ReactNode } from 'react';
import {
  Button,
  GhostButton,
  Note,
  Skeleton,
  SyncMark,
  Text,
  TextEditor,
  type IssueLinkActions,
  type SyncMarkView,
} from '../primitives';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './IssueDescriptionPresenter.module.css';

interface IssueDescriptionPresenterProps {
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  /** Markdown; '' when the issue has none. */
  text: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  renderAttachment?: (name: string, block: boolean) => ReactNode;
  /** Set when it can be edited here: an Edit button by the heading. */
  onEdit?: () => void;
  /** A description change not in Jira yet, or refused. */
  mark?: SyncMarkView;
  /** Being edited: the Markdown, and what saving would drop from Jira's. */
  editing?: {
    value: string;
    loses: string[];
    saveShortcut?: string;
    onChange: (value: string) => void;
    onSave: () => void;
    onCancel: () => void;
  };
}

/** "Description" and the issue's rendered Markdown, in full. */
export function IssueDescriptionPresenter({
  state,
  message,
  text,
  linkFor,
  onOpenUrl,
  renderAttachment,
  onEdit,
  mark,
  editing,
}: IssueDescriptionPresenterProps) {
  return (
    <section className={styles.section}>
      <span className={styles.heading}>
        <Text variant="sideHeading">Description</Text>
        {mark && <SyncMark {...mark} size="xs" />}
        {onEdit && !editing && (
          <span className={styles.edit}>
            <GhostButton label="Edit" onClick={onEdit} />
          </span>
        )}
      </span>
      {editing ? (
        <div className={styles.editing}>
          {editing.loses.length > 0 && (
            <Note icon="refused">
              Saving here drops what the app can’t write back:{' '}
              {editing.loses.join(', ')}. Edit in Jira to keep them.
            </Note>
          )}
          <TextEditor
            label="Description"
            value={editing.value}
            placeholder="Markdown: **bold**, lists, `code`, [links](https://…)"
            onChange={editing.onChange}
            onSave={editing.onSave}
            onCancel={editing.onCancel}
          />
          <span className={styles.actions}>
            <Button size="xs" variant="flat" onClick={editing.onCancel}>
              Cancel
            </Button>
            <Button
              size="xs"
              variant="primary"
              shortcut={editing.saveShortcut}
              onClick={editing.onSave}
            >
              Save
            </Button>
          </span>
        </div>
      ) : state === 'loading' ? (
        <div className={styles.skeleton}>
          <Skeleton width={0.9} />
          <Skeleton width={0.75} />
          <Skeleton width={0.5} />
        </div>
      ) : state === 'unavailable' ? (
        <Text variant="detailMuted">{message}</Text>
      ) : text ? (
        <MarkdownPresenter
          text={text}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
          renderAttachment={renderAttachment}
        />
      ) : (
        <Text variant="detailMuted">No description.</Text>
      )}
    </section>
  );
}
