import { useRef, useState } from 'react';
import { adfMarkdown } from '../../shared/adf';
import {
  NO_FIELD_ASSISTANT,
  type FieldSuggestion,
  type FieldTarget,
} from '../../shared/field-suggestions';
import { bindingLabel } from '../../shared/keymap';
import { markdownAdf } from '../../shared/markdown-adf';
import type { IssueRichField } from '../../shared/rich-fields';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type AdfDoc,
  type RichNode,
} from '../../shared/rich-text';
import { useAttachFiles } from '../data/useAttachFiles';
import { useIssueFieldAssistant } from '../data/useFieldAssistant';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { useIssueRichFields } from '../data/useRichFields';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import {
  useFieldTabRequest,
  useWaitingSuggestion,
} from '../hooks/useFieldTabRequest';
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
import type { RenderAttachment } from '../presenters/MarkdownPresenter';
import { TextEditPresenter } from '../presenters/TextEditPresenter';
import { RichTextEditor, type IssueLinkActions } from '../primitives';
import { plainPreview } from '../view/assistantShape';
import { suggestionMeta } from '../view/fieldShape';
import { richImageOf } from '../view/richImages';
import { syncMarkView } from '../view/syncStatus';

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

/** What is being edited in place: a field's text, or a suggestion first. */
type Editing = {
  key: string;
  field: FieldTarget;
  doc: RichNode;
  /** Editing a suggestion first: the answer carrying it. */
  messageId?: string;
};

/** A generation (`issue.generateField`) that couldn't start, and why. */
type GenerateError = { key: string; field: FieldTarget; text: string };

/** A field's text as the editor opens it: Jira's rich text, else its Markdown. */
const editorDoc = (adf: unknown, text: string | null | undefined) =>
  adfToEditor((adf as AdfDoc | null) ?? (text ? markdownAdf(text) : null));

/**
 * The description, then the issue's rich-text fields (Testing instructions,
 * Release instructions…) as quiet rows under it. Each is edited in place;
 * `issue.generateField` (⌘K, a recipe or the chat) asks the Assistant (its
 * progress shows in the issue's chat), whose text waits in the field's section as a suggestion until it is
 * accepted, edited first or discarded. Handles the window's
 * `issue.editDescription`, `issue.editField`, `issue.generateField` and
 * `issue.*Suggestion` commands for its issue.
 */
export function IssueDescriptionContainer({
  issueKey,
  state,
  message,
  linkFor,
  onOpenUrl,
  renderAttachment,
}: IssueDescriptionContainerProps) {
  const details = useIssueDetails(issueKey).data ?? null;
  const fields = useIssueRichFields(issueKey).data ?? [];
  const assistant = useIssueFieldAssistant(issueKey).data ?? NO_FIELD_ASSISTANT;
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const { platform } = usePlatform();
  const now = useNow();
  const setField = useMutation('issueSetField');
  const draftState = useMutation('messageDraftState');
  const sections = useRef(new Map<FieldTarget, HTMLElement>());
  const fetched = state === 'ready';

  // The fields unfolded, the text being edited and a generation that
  // couldn't start: this issue's only.
  const [unfolded, setUnfolded] = useState<{
    key: string;
    fields: ReadonlySet<FieldTarget>;
  }>({ key: issueKey, fields: new Set() });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [failed, setFailed] = useState<GenerateError | null>(null);
  const open = unfolded.key === issueKey ? unfolded.fields : new Set();
  const edit = editing?.key === issueKey ? editing : null;
  const failure = failed?.key === issueKey ? failed : null;
  const setOpen = (field: FieldTarget, on: boolean) =>
    setUnfolded((current) => {
      const next = new Set(current.key === issueKey ? current.fields : []);
      if (on) next.add(field);
      else next.delete(field);
      return { key: issueKey, fields: next };
    });

  const richField = (id: FieldTarget): IssueRichField | undefined =>
    id === 'description' ? undefined : fields.find((f) => f.id === id);
  const nameOf = (id: FieldTarget) =>
    id === 'description' ? 'Description' : (richField(id)?.name ?? '');
  const suggestionOf = (id: FieldTarget) =>
    assistant.suggestions.find((s) => s.field === id);
  /** The suggestion a command means: its field's, else the newest. */
  const pick = (field?: FieldTarget): FieldSuggestion | undefined =>
    field
      ? suggestionOf(field)
      : [...assistant.suggestions].sort((a, b) => b.createdAt - a.createdAt)[0];

  const startEdit = (id: FieldTarget) => {
    if (id === 'description') {
      setEditing({
        key: issueKey,
        field: id,
        doc: editorDoc(details?.descriptionAdf, details?.description),
      });
      return;
    }
    const field = richField(id);
    if (field) {
      setOpen(id, true);
      setEditing({
        key: issueKey,
        field: id,
        doc: editorDoc(field.adf, field.text),
      });
    }
  };
  // Its progress shows in the issue's chat, brought forward.
  const runGenerate = (field: FieldTarget) => {
    setFailed(null);
    runCommand('assistant.generateField', { issueKey, field })
      .then(() => runCommand('issue.openConversation', { key: issueKey }))
      .catch((error: unknown) =>
        setFailed({
          key: issueKey,
          field,
          text: error instanceof Error ? error.message : String(error),
        }),
      );
  };
  const accept = (suggestion: FieldSuggestion) =>
    void runCommand('assistant.applyDraft', {
      messageId: suggestion.messageId,
    });
  const editFirst = (suggestion: FieldSuggestion) =>
    setEditing({
      key: issueKey,
      field: suggestion.field,
      doc: adfToEditor(markdownAdf(suggestion.text)),
      messageId: suggestion.messageId,
    });
  const discard = (suggestion: FieldSuggestion) => {
    if (edit?.messageId === suggestion.messageId) setEditing(null);
    void draftState.run({ id: suggestion.messageId, state: 'discarded' });
  };
  const reveal = (field: FieldTarget) => {
    if (field !== 'description') setOpen(field, true);
    requestAnimationFrame(() =>
      sections.current
        .get(field)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  };

  // Show in issue from a chat or the Assistant page, also before it mounted.
  useFieldTabRequest(issueKey, reveal);

  // The issue's commands, for this issue: Edit, Generate, and the
  // suggestion's Accept, Edit first, Discard and Show in issue.
  const mine = (key: string) => key === issueKey;
  const waiting = assistant.suggestions.length > 0;
  useWaitingSuggestion(issueKey, waiting);
  useCommandHandler('issue.editDescription', ({ key }) => {
    if (mine(key) && fetched) startEdit('description');
  });
  useCommandHandler('issue.editField', ({ key, field }) => {
    if (mine(key) && richField(field)) startEdit(field);
  });
  useCommandHandler(
    'issue.generateField',
    ({ key, field }) => {
      if (mine(key)) runGenerate(field ?? 'description');
    },
    fetched,
  );
  useCommandHandler(
    'issue.acceptSuggestion',
    ({ key, field }) => {
      const suggestion = mine(key) ? pick(field) : undefined;
      if (suggestion) accept(suggestion);
    },
    waiting,
  );
  useCommandHandler(
    'issue.editSuggestion',
    ({ key, field }) => {
      const suggestion = mine(key) ? pick(field) : undefined;
      if (suggestion) editFirst(suggestion);
    },
    waiting,
  );
  useCommandHandler(
    'issue.discardSuggestion',
    ({ key, field }) => {
      const suggestion = mine(key) ? pick(field) : undefined;
      if (suggestion) discard(suggestion);
    },
    waiting,
  );
  useCommandHandler(
    'issue.showSuggestion',
    ({ key, field }) => {
      // A named field comes through `showFieldInIssue` (the window's
      // handler); with none named, the newest suggestion's.
      if (!mine(key) || field) return;
      const target = pick()?.field;
      if (target) reveal(target);
    },
    waiting,
  );

  // Unchanged text changes nothing (the mutation checks against Jira's).
  const save = () => {
    if (!edit) return;
    const adf = editorToAdf(edit.doc);
    setEditing(null);
    if (edit.messageId) {
      // A suggestion edited first: accepted with the edit.
      void runCommand('assistant.applyDraft', {
        messageId: edit.messageId,
        text: adfMarkdown(adf),
      });
      return;
    }
    void setField.run({
      key: issueKey,
      field: edit.field,
      value: isEmptyAdf(adf) ? null : adf,
    });
  };
  const cancel = () => setEditing(null);

  /** The editor in place of `field`'s text, or of its suggestion. */
  const editingOf = (field: FieldTarget): FieldEditing | undefined => {
    if (edit?.field !== field) return undefined;
    const name = nameOf(field);
    return {
      editor: (
        <RichTextEditor
          key={`${field}:${edit.messageId ?? 'field'}`}
          label={edit.messageId ? `Suggested ${name}` : name}
          initial={edit.doc}
          placeholder={
            field === 'description'
              ? 'Describe the issue. Type @ to mention someone.'
              : `${name}. Type @ to mention someone.`
          }
          autoFocus
          onChange={(doc) => setEditing({ ...edit, doc })}
          onSubmit={save}
          onCancel={cancel}
          {...mentions}
          onFiles={attachFiles}
          imageOf={richImageOf(details?.attachments ?? [])}
        />
      ),
      saveShortcut: bindingLabel('Mod+Enter', platform),
      onSave: save,
      onCancel: cancel,
    };
  };

  /** The suggestion waiting for `field`, with its editor while edited first. */
  const suggestionFor = (field: FieldTarget, inPlace?: FieldEditing) => {
    const suggestion = suggestionOf(field);
    if (!suggestion) return undefined;
    return (
      <FieldSuggestionPresenter
        meta={suggestionMeta(suggestion.basis, suggestion.createdAt, now)}
        text={suggestion.text}
        linkFor={linkFor}
        onOpenUrl={onOpenUrl}
        editor={
          edit?.messageId === suggestion.messageId && inPlace ? (
            <TextEditPresenter {...inPlace} />
          ) : undefined
        }
        onAccept={() =>
          void runCommand('issue.acceptSuggestion', { key: issueKey, field })
        }
        onEditFirst={() =>
          void runCommand('issue.editSuggestion', { key: issueKey, field })
        }
        onDiscard={() =>
          void runCommand('issue.discardSuggestion', { key: issueKey, field })
        }
      />
    );
  };

  const sectionRef = (field: FieldTarget) => (element: HTMLElement | null) => {
    if (element) sections.current.set(field, element);
    else sections.current.delete(field);
  };

  const descriptionEditing = editingOf('description');
  const description = (
    <IssueDescriptionPresenter
      state={state}
      message={message}
      text={details?.description ?? ''}
      adf={details?.descriptionAdf ?? undefined}
      linkFor={linkFor}
      onOpenUrl={onOpenUrl}
      renderAttachment={renderAttachment}
      onEdit={
        fetched
          ? () => void runCommand('issue.editDescription', { key: issueKey })
          : undefined
      }
      mark={syncMarkView('description', details?.pending.fields.description)}
      editing={edit?.messageId ? undefined : descriptionEditing}
      suggestion={suggestionFor('description', descriptionEditing)}
      error={failure?.field === 'description' ? failure.text : undefined}
      sectionRef={sectionRef('description')}
    />
  );
  if (fields.length === 0) return description;

  return (
    <>
      {description}
      <IssueRichFieldsPresenter>
        {fields.map((field) => {
          const inPlace = editingOf(field.id);
          const text = field.text ?? '';
          return (
            <IssueRichFieldPresenter
              key={field.id}
              name={field.name}
              text={text}
              adf={field.adf ?? undefined}
              preview={plainPreview(text)}
              expanded={open.has(field.id)}
              onToggle={() => setOpen(field.id, !open.has(field.id))}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              mark={syncMarkView(field.name, field.pending)}
              onEdit={
                fetched
                  ? () =>
                      void runCommand('issue.editField', {
                        key: issueKey,
                        field: field.id,
                      })
                  : undefined
              }
              editing={edit?.messageId ? undefined : inPlace}
              suggestion={suggestionFor(field.id, inPlace)}
              error={failure?.field === field.id ? failure.text : undefined}
              sectionRef={sectionRef(field.id)}
            />
          );
        })}
      </IssueRichFieldsPresenter>
    </>
  );
}
