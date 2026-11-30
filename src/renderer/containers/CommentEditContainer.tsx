import { useState } from 'react';
import { bindingLabel } from '../../shared/keymap';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import type { IssueComment } from '../../shared/data/models';
import { useAttachFiles } from '../data/useAttachFiles';
import { useMutation } from '../data/useMutation';
import {
  heldCommentDraft,
  holdCommentDraft,
  setCommentEditing,
} from '../hooks/useCommentEditing';
import { useMentions } from '../hooks/useMentions';
import { usePlatform } from '../hooks/usePlatform';
import { TextEditPresenter } from '../presenters/TextEditPresenter';
import { RichTextEditor } from '../primitives';

/** One of your comments, edited in place. */
export function CommentEditContainer({
  issueKey,
  comment,
  imageOf,
}: {
  issueKey: string;
  comment: IssueComment;
  /** An embedded image's address (`richImageOf`). */
  imageOf?: (adf: RichNode) => string | null;
}) {
  // What was typed before Jira's copy replaced the comment being sent.
  const [held] = useState(heldCommentDraft);
  const [draft, setDraft] = useState<RichNode | null>(held);
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const editComment = useMutation('issueCommentEdit');
  const { platform } = usePlatform();

  // Unchanged (no draft) saves nothing; an emptied comment isn't saved.
  const save = () => {
    setCommentEditing(null);
    const adf = draft && editorToAdf(draft);
    if (adf && !isEmptyAdf(adf)) {
      void editComment.run({ key: issueKey, id: comment.id, body: adf });
    }
  };
  const cancel = () => setCommentEditing(null);

  return (
    <TextEditPresenter
      editor={
        <RichTextEditor
          label="Comment"
          // Jira's rich text; one read before it was kept, from its Markdown.
          initial={
            held ?? adfToEditor(comment.adf ?? markdownAdf(comment.body))
          }
          autoFocus
          onChange={(next) => {
            setDraft(next);
            holdCommentDraft(next);
          }}
          onSubmit={save}
          onCancel={cancel}
          {...mentions}
          onFiles={attachFiles}
          imageOf={imageOf}
        />
      }
      saveShortcut={bindingLabel('Mod+Enter', platform)}
      onSave={save}
      onCancel={cancel}
    />
  );
}
