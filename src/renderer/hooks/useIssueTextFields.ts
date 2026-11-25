import { useRef, useState } from 'react';
import { adfMarkdown } from '../../shared/adf';
import { fieldEditorDoc, suggestionPicked } from '../../shared/field-editing';
import {
  NO_FIELD_ASSISTANT,
  type FieldSuggestion,
  type FieldTarget,
} from '../../shared/field-suggestions';
import { markdownAdf } from '../../shared/markdown-adf';
import type { IssueRichField } from '../../shared/rich-fields';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useIssueFieldAssistant } from '../data/useFieldAssistant';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { useIssueRichFields } from '../data/useRichFields';
import { runCommand, useCommandHandler } from './useCommands';
import { useFieldTabRequest, useWaitingSuggestion } from './useFieldTabRequest';
import { errorMessage } from '../../shared/errors';

/** What is being edited in place: a field's text, or a suggestion first. */
type Editing = {
  key: string;
  field: FieldTarget;
  doc: RichNode;
  /** Editing a suggestion first: the answer carrying it. */
  messageId?: string;
};

/** A generation (`issues.generateField`) that couldn't start, and why. */
type GenerateError = { key: string; field: FieldTarget; text: string };

/**
 * The description and the issue's rich-text fields: which are unfolded, the
 * one being edited, and the window's `issues.editDescription`,
 * `issues.editField`, `issues.generateField` and `issue.*Suggestion` commands
 * for this issue. `fetched`: there's text to edit.
 */
export function useIssueTextFields(issueKey: string, fetched: boolean) {
  const details = useIssueDetails(issueKey).data ?? null;
  const fields = useIssueRichFields(issueKey).data ?? [];
  const assistant = useIssueFieldAssistant(issueKey).data ?? NO_FIELD_ASSISTANT;
  const setField = useMutation('issueSetField');
  const draftState = useMutation('messageDraftState');
  const sections = useRef(new Map<FieldTarget, HTMLElement>());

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
  const pick = (field?: FieldTarget) =>
    suggestionPicked(assistant.suggestions, field);

  const startEdit = (id: FieldTarget) => {
    if (id === 'description') {
      setEditing({
        key: issueKey,
        field: id,
        doc: fieldEditorDoc(details?.descriptionAdf, details?.description),
      });
      return;
    }
    const field = richField(id);
    if (field) {
      setOpen(id, true);
      setEditing({
        key: issueKey,
        field: id,
        doc: fieldEditorDoc(field.adf, field.text),
      });
    }
  };
  // Its progress shows in the chat it runs in, brought forward.
  const runGenerate = (field: FieldTarget) => {
    setFailed(null);
    runCommand('assistant.generateField', { issueKey, field })
      .then((started) =>
        started
          ? runCommand('assistant.showChat', {
              id: started.conversationId,
            })
          : undefined,
      )
      .catch((error: unknown) =>
        setFailed({
          key: issueKey,
          field,
          text: errorMessage(error),
        }),
      );
  };
  const accept = (suggestion: FieldSuggestion) =>
    void runCommand('assistant.applyReplyDraft', {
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
  useCommandHandler('issues.editDescription', ({ key }) => {
    if (mine(key) && fetched) startEdit('description');
  });
  useCommandHandler('issues.editField', ({ key, field }) => {
    if (mine(key) && richField(field)) startEdit(field);
  });
  useCommandHandler(
    'issues.generateField',
    ({ key, field }) => {
      if (mine(key)) runGenerate(field ?? 'description');
    },
    fetched,
  );
  useCommandHandler(
    'issues.acceptSuggestion',
    ({ key, field }) => {
      const suggestion = mine(key) ? pick(field) : undefined;
      if (suggestion) accept(suggestion);
    },
    waiting,
  );
  useCommandHandler(
    'issues.editSuggestion',
    ({ key, field }) => {
      const suggestion = mine(key) ? pick(field) : undefined;
      if (suggestion) editFirst(suggestion);
    },
    waiting,
  );
  useCommandHandler(
    'issues.discardSuggestion',
    ({ key, field }) => {
      const suggestion = mine(key) ? pick(field) : undefined;
      if (suggestion) discard(suggestion);
    },
    waiting,
  );
  useCommandHandler(
    'issues.showSuggestion',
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
      void runCommand('assistant.applyReplyDraft', {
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

  return {
    details,
    fields,
    edit,
    /** A generation of this field that couldn't start: why. */
    errorOf: (field: FieldTarget) =>
      failure?.field === field ? failure.text : undefined,
    isOpen: (field: FieldTarget) => open.has(field),
    toggle: (field: FieldTarget) => setOpen(field, !open.has(field)),
    nameOf,
    suggestionOf: (field: FieldTarget) => pick(field),
    change: (doc: RichNode) => edit && setEditing({ ...edit, doc }),
    save,
    cancel: () => setEditing(null),
    /** Where `reveal` scrolls to, for a field. */
    sectionRef: (field: FieldTarget) => (element: HTMLElement | null) => {
      if (element) sections.current.set(field, element);
      else sections.current.delete(field);
    },
  };
}
