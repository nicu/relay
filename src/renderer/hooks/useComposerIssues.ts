import type { RefObject } from 'react';
import type { Issue } from '../../shared/data/models';
import { issueTagNodes } from '../../shared/rich-text';
import { issueTypeKind } from '../../shared/workflow';
import { caretAnchor, type RichTextEditorHandle } from '../primitives';
import type { NewChatAbout } from '../../shared/conversations';
import { composerIssueEntries, pickedAbout } from '../view-models/composer';
import { useContextMenu } from './useContextMenu';
import { useIssueCandidates } from './useIssueCandidates';
import { useNewChatScope } from './useNewChatScope';

/**
 * `#` in the ask box: in a chat, the issue's tag (`#KEY`) where the `#` was; in
 * a new chat, what the chat is about. The menu takes focus (its field
 * filters it), and gives it back on closing.
 */
export function useComposerIssues(
  editor: RefObject<RichTextEditorHandle | null>,
  newChat: boolean,
) {
  const openMenu = useContextMenu();
  const candidates = useIssueCandidates();
  const [{ about }, setScope] = useNewChatScope();

  const pickAbout = (next: NewChatAbout) => {
    setScope({ about: next });
    editor.current?.focus();
  };
  const pickIssue = (issue: Issue) => {
    if (!newChat) {
      editor.current?.insertNodes(issueTagNodes(issue.key));
      return;
    }
    pickAbout({
      kind: issueTypeKind(issue.type) === 'epic' ? 'epic' : 'issue',
      key: issue.key,
    });
  };
  const open = () => {
    const label = newChat ? 'Ask about' : 'Mention an issue';
    const rows = candidates.issues.map((issue) =>
      candidates.row(
        issue,
        pickIssue,
        newChat && pickedAbout(about) === issue.key,
      ),
    );
    void openMenu(
      composerIssueEntries({
        label,
        rows,
        newChat,
        about,
        onMyWork: () => pickAbout({ kind: 'myWork' }),
      }),
      caretAnchor(),
      { ...candidates.options(pickIssue), label },
    );
  };

  return { about, pickAbout, open };
}
