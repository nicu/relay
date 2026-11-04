import type { RefObject } from 'react';
import type { Issue } from '../../shared/data/models';
import { issueTagNodes } from '../../shared/rich-text';
import { caretAnchor, type RichTextEditorHandle } from '../primitives';
import { composerIssueEntries } from '../view-models/composer';
import { useContextMenu } from './useContextMenu';
import { useIssueCandidates } from './useIssueCandidates';

/**
 * `#` in the ask box: an issue's tag (`#PAY-12`, a tag node) where the `#` was,
 * in a new chat as in one asked in: the chat is about what it tags. The
 * menu takes focus (its field filters it), and gives it back on closing.
 */
export function useComposerIssues(
  editor: RefObject<RichTextEditorHandle | null>,
) {
  const openMenu = useContextMenu();
  const candidates = useIssueCandidates();

  const pickIssue = (issue: Issue) => {
    editor.current?.insertNodes(issueTagNodes(issue.key));
  };
  const open = () => {
    const label = 'Tag an issue';
    const rows = candidates.issues.map((issue) =>
      candidates.row(issue, pickIssue, false),
    );
    void openMenu(composerIssueEntries({ label, rows }), caretAnchor(), {
      ...candidates.options(pickIssue),
      label,
    });
  };

  return { open };
}
