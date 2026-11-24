import { fieldPlaceholder } from '../../shared/field-editing';
import {
  type FieldTarget,
  suggestionMeta,
} from '../../shared/field-suggestions';
import { bindingLabel } from '../../shared/keymap';
import { useAttachFiles } from '../data/useAttachFiles';
import { runCommand } from '../hooks/useCommands';
import { useIssueTextFields } from '../hooks/useIssueTextFields';
import { useMentions } from '../hooks/useMentions';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { FieldSuggestionPresenter } from '../presenters/FieldSuggestionPresenter';
import {
  IssueDescriptionPresenter,
  type FieldEditing,
} from '../presenters/IssueDescriptionPresenter';
import {
  IssueRichFieldPresenter,
  IssueRichFieldsPresenter,
} from '../presenters/IssueRichFieldPresenter';
import {
  type RenderAttachment,
  markdownBlocks,
  richBlocks,
} from '../view-models/prose';
import { TextEditPresenter } from '../presenters/TextEditPresenter';
import { RichTextEditor, type IssueLinkActions } from '../primitives';
import { plainMarkdown } from '../../shared/markdown';
import { richFieldRow } from '../view-models/issuePanel';
import { richImageOf } from '../view-models/richImages';
import { syncMarkView } from '../view-models/syncStatus';

interface IssueDescriptionContainerProps {
  issueKey: string;
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  /** Draws the files the description embeds. */
  renderAttachment?: RenderAttachment;
}

/**
 * The description, then the issue's rich-text fields (Testing instructions,
 * Release instructions…) as quiet rows under it. Each is edited in place;
 * `issues.generateField` (⌘K, a skill or the chat) asks the Assistant (its
 * progress shows in the issue's chat), whose text waits in the field's section as a suggestion until it is
 * accepted, edited first or discarded (`useIssueTextFields`).
 */
export function IssueDescriptionContainer({
  issueKey,
  state,
  message,
  linkFor,
  onOpenUrl,
  renderAttachment,
}: IssueDescriptionContainerProps) {
  const fetched = state === 'ready';
  const text = useIssueTextFields(issueKey, fetched);
  const { details, fields, edit } = text;
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const { platform } = usePlatform();
  const now = useNow();

  /** The editor in place of `field`'s text, or of its suggestion. */
  const editingOf = (field: FieldTarget): FieldEditing | undefined => {
    if (edit?.field !== field) return undefined;
    const name = text.nameOf(field);
    return {
      editor: (
        <RichTextEditor
          key={`${field}:${edit.messageId ?? 'field'}`}
          label={edit.messageId ? `Suggested ${name}` : name}
          initial={edit.doc}
          placeholder={fieldPlaceholder(field, name)}
          autoFocus
          onChange={text.change}
          onSubmit={text.save}
          onCancel={text.cancel}
          {...mentions}
          onFiles={attachFiles}
          imageOf={richImageOf(details?.attachments ?? [])}
        />
      ),
      saveShortcut: bindingLabel('Mod+Enter', platform),
      onSave: text.save,
      onCancel: text.cancel,
    };
  };

  /** The suggestion waiting for `field`, with its editor while edited first. */
  const suggestionFor = (field: FieldTarget, inPlace?: FieldEditing) => {
    const suggestion = text.suggestionOf(field);
    if (!suggestion) return undefined;
    return (
      <FieldSuggestionPresenter
        meta={suggestionMeta(suggestion.basis, suggestion.createdAt, now)}
        blocks={markdownBlocks(suggestion.text, { revealLinkTargets: true })}
        linkFor={linkFor}
        onOpenUrl={onOpenUrl}
        editor={
          edit?.messageId === suggestion.messageId && inPlace ? (
            <TextEditPresenter {...inPlace} />
          ) : undefined
        }
        onAccept={() =>
          void runCommand('issues.acceptSuggestion', { key: issueKey, field })
        }
        onEditFirst={() =>
          void runCommand('issues.editSuggestion', { key: issueKey, field })
        }
        onDiscard={() =>
          void runCommand('issues.discardSuggestion', { key: issueKey, field })
        }
      />
    );
  };

  const descriptionEditing = editingOf('description');
  const description = (
    <IssueDescriptionPresenter
      state={state}
      message={message}
      text={details?.description ?? ''}
      blocks={richBlocks(details?.descriptionAdf, details?.description ?? '')}
      linkFor={linkFor}
      onOpenUrl={onOpenUrl}
      renderAttachment={renderAttachment}
      onEdit={
        fetched
          ? () => void runCommand('issues.editDescription', { key: issueKey })
          : undefined
      }
      mark={syncMarkView(
        'description',
        details?.pendingFields.fields.description,
      )}
      editing={edit?.messageId ? undefined : descriptionEditing}
      suggestion={suggestionFor('description', descriptionEditing)}
      error={text.errorOf('description')}
      sectionRef={text.sectionRef('description')}
    />
  );
  if (fields.length === 0) return description;

  return (
    <>
      {description}
      <IssueRichFieldsPresenter>
        {fields.map((field) => {
          const inPlace = editingOf(field.id);
          const editing = edit?.messageId ? undefined : inPlace;
          const fieldText = field.text ?? '';
          const suggestion = suggestionFor(field.id, inPlace);
          const error = text.errorOf(field.id);
          const expanded = text.isOpen(field.id);
          return (
            <IssueRichFieldPresenter
              key={field.id}
              name={field.name}
              blocks={richBlocks(field.adf, fieldText)}
              row={richFieldRow({
                text: fieldText,
                preview: plainMarkdown(fieldText),
                expanded,
                editable: fetched,
                editing: !!editing,
                suggestion: !!suggestion,
                error: !!error,
              })}
              expanded={expanded}
              onToggle={() => text.toggle(field.id)}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              mark={syncMarkView(field.name, field)}
              onEdit={
                fetched
                  ? () =>
                      void runCommand('issues.editField', {
                        key: issueKey,
                        field: field.id,
                      })
                  : undefined
              }
              editing={editing}
              suggestion={suggestion}
              error={error}
              sectionRef={text.sectionRef(field.id)}
            />
          );
        })}
      </IssueRichFieldsPresenter>
    </>
  );
}
