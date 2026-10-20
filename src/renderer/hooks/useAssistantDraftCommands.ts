import type { AssistantRun } from '../../shared/assistant';
import { markdownAdf } from '../../shared/markdown-adf';
import { adfToEditor, type RichNode } from '../../shared/rich-text';
import { runCommand, useCommandHandler } from './useCommands';

/**
 * The Assistant's draft commands for the issue a panel shows: Post
 * (`assistant.postDraft`, through main's `assistant.post`, one undo step with
 * the comment) and Edit (`assistant.editDraft`, into this panel's composer).
 * Handled only while the issue has a finished draft (Edit: and a composer),
 * so ⌘K offers them only then.
 */
export function useAssistantDraftCommands(
  issueKey: string,
  run: AssistantRun | null,
  /** Puts a draft in the issue's composer; none while there's no composer. */
  onEdit?: (doc: RichNode) => void,
) {
  const draft = run?.state === 'done' && run.text ? run : null;
  useCommandHandler(
    'assistant.postDraft',
    ({ key }) => {
      if (draft && key === issueKey) {
        void runCommand('assistant.post', { runId: draft.id });
      }
    },
    !!draft,
  );
  useCommandHandler(
    'assistant.editDraft',
    ({ key }) => {
      if (!draft || !onEdit || key !== issueKey) return;
      // As the composer holds text: converted from the draft's Markdown.
      onEdit(adfToEditor(markdownAdf(draft.text ?? '')));
      void runCommand('assistant.dismiss', { runId: draft.id });
    },
    !!draft && !!onEdit,
  );
}
