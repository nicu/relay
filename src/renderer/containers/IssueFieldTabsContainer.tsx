import { useState } from 'react';
import { bindingLabel } from '../../shared/keymap';
import { markdownAdf } from '../../shared/markdown-adf';
import type { IssueRichField, RichFieldId } from '../../shared/rich-fields';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type AdfDoc,
  type RichNode,
} from '../../shared/rich-text';
import { useAttachFiles } from '../data/useAttachFiles';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { useIssueRichFields } from '../data/useRichFields';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useMentions } from '../hooks/useMentions';
import { usePlatform } from '../hooks/usePlatform';
import {
  IssueDescriptionPresenter,
  type IssueDescriptionPresenterProps,
} from '../presenters/IssueDescriptionPresenter';
import { PanelTabs, RichTextEditor, type PanelTab } from '../primitives';
import { richImageOf } from '../view/richImages';
import { syncMarkView } from '../view/syncStatus';

interface IssueFieldTabsContainerProps {
  issueKey: string;
  /**
   * The issue panel's description, as its presenter's props (less the
   * heading the tabs take); the fields draw with its state, links and
   * attachments.
   */
  description: Omit<IssueDescriptionPresenterProps, 'heading'>;
}

type FieldTab = 'description' | RichFieldId;

/** A field's text as the editor opens it: Jira's rich text, else its Markdown. */
const editorDoc = (field: IssueRichField) =>
  adfToEditor(
    (field.adf as AdfDoc | null) ??
      (field.text ? markdownAdf(field.text) : null),
  );

/**
 * The description and the issue's rich-text fields (Testing instructions,
 * Release instructions…) as tabs, each viewable and editable like the
 * description. With no such fields it draws the description alone.
 *
 * The tabs take the description's heading, and the fields draw with the
 * description's own state, links and attachments (its presenter's props), so
 * they read and behave the same.
 */
export function IssueFieldTabsContainer({
  issueKey,
  description,
}: IssueFieldTabsContainerProps) {
  const fields = useIssueRichFields(issueKey).data ?? [];
  const attachments = useIssueDetails(issueKey).data?.attachments ?? [];
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const { platform } = usePlatform();
  const setField = useMutation('issueSetField');

  // The tab shown and the field being edited, for this issue only.
  const [shown, setShown] = useState<{ key: string; tab: FieldTab }>({
    key: issueKey,
    tab: 'description',
  });
  const [editing, setEditing] = useState<{
    key: string;
    field: RichFieldId;
    doc: RichNode;
  } | null>(null);
  const tab: FieldTab =
    shown.key === issueKey &&
    (shown.tab === 'description' || fields.some((f) => f.id === shown.tab))
      ? shown.tab
      : 'description';
  const draft = editing?.key === issueKey ? editing : null;
  const show = (next: FieldTab) => setShown({ key: issueKey, tab: next });

  // Editing the description brings its tab forward.
  useCommandHandler('issue.editDescription', ({ key }) => {
    if (key === issueKey) show('description');
  });
  // Editing a field brings its tab forward, in its editor.
  useCommandHandler('issue.editField', ({ key, field: id }) => {
    const field = fields.find((f) => f.id === id);
    if (key !== issueKey || !field) return;
    show(field.id);
    setEditing({ key: issueKey, field: field.id, doc: editorDoc(field) });
  });

  const descriptionProps = description;
  if (fields.length === 0)
    return <IssueDescriptionPresenter {...descriptionProps} />;

  const tabs: PanelTab<FieldTab>[] = [
    { value: 'description', label: 'Description' },
    ...fields.map((field) => ({ value: field.id, label: field.name })),
  ];
  const heading = (
    <PanelTabs
      tabs={tabs}
      value={tab}
      label="Description and fields"
      inline
      onChange={show}
    />
  );
  if (tab === 'description') {
    return (
      <IssueDescriptionPresenter {...descriptionProps} heading={heading} />
    );
  }

  const field = fields.find((f) => f.id === tab) as IssueRichField;
  const cancel = () => setEditing(null);
  // Unchanged text changes nothing (the mutation checks against Jira's).
  const save = () => {
    if (!draft) return;
    const adf = editorToAdf(draft.doc);
    setEditing(null);
    void setField.run({
      key: issueKey,
      field: draft.field,
      value: isEmptyAdf(adf) ? null : adf,
    });
  };
  const fetched = descriptionProps.state === 'ready';
  return (
    <IssueDescriptionPresenter
      state={descriptionProps.state}
      message={descriptionProps.message}
      heading={heading}
      text={field.text ?? ''}
      adf={field.adf ?? undefined}
      emptyText={`No ${field.name}.`}
      linkFor={descriptionProps.linkFor}
      onOpenUrl={descriptionProps.onOpenUrl}
      renderAttachment={descriptionProps.renderAttachment}
      onEdit={
        fetched
          ? () =>
              void runCommand('issue.editField', {
                key: issueKey,
                field: field.id,
              })
          : undefined
      }
      mark={syncMarkView(field.name, field.pending)}
      editing={
        draft?.field === field.id
          ? {
              editor: (
                <RichTextEditor
                  key={field.id}
                  label={field.name}
                  initial={draft.doc}
                  placeholder={`${field.name}. Type @ to mention someone.`}
                  autoFocus
                  onChange={(doc) =>
                    setEditing({ key: issueKey, field: field.id, doc })
                  }
                  onSubmit={save}
                  onCancel={cancel}
                  {...mentions}
                  onFiles={attachFiles}
                  imageOf={richImageOf(attachments)}
                />
              ),
              saveShortcut: bindingLabel('Mod+Enter', platform),
              onSave: save,
              onCancel: cancel,
            }
          : undefined
      }
    />
  );
}
