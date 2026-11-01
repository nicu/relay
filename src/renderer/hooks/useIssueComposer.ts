import { useRef, useState } from 'react';
import type { IssueComment } from '../../shared/data/models';
import {
  composerPlaceholder,
  lastByOther,
  replyComment,
  replyTarget,
} from '../../shared/issue-thread';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useAttachFiles } from '../data/useAttachFiles';
import { useMutation } from '../data/useMutation';
import type { RichTextEditorHandle } from '../primitives';
import { pickFiles } from './pickFiles';
import { useCommandHandler } from './useCommands';
import { useMentions } from './useMentions';
import { useResizableSize } from './useResizableSize';
import { useTokenPx } from './useTokenPx';

/**
 * The comment being written under an issue: kept per issue while shown, and
 * `issue.comment`, `comment.attachFile` and `comment.reply`, which stay
 * handled while the box isn't drawn. Jira's API has no threads, so a reply
 * is a comment that mentions the person: an empty box says who it answers
 * and takes the mention with the first thing typed.
 */
export function useIssueComposer({
  issueKey,
  inbox,
  comments,
  mine,
  focusComment,
}: {
  issueKey: string;
  /** Inbox's item: it says Reply to the last person, not Comment on. */
  inbox: boolean;
  comments: IssueComment[];
  mine: (comment: IssueComment) => boolean;
  /** The comment Inbox opened at: what a reply answers unless told. */
  focusComment: string | null;
}) {
  const [draft, setDraft] = useState<{ key: string; doc: RichNode } | null>(
    null,
  );
  const draftAdf = draft?.key === issueKey ? editorToAdf(draft.doc) : null;
  const written = !!draftAdf && !isEmptyAdf(draftAdf);
  const editor = useRef<RichTextEditorHandle>(null);
  const input = useRef<HTMLDivElement>(null);
  // Whom the empty composer replies to (`comment.reply`).
  const [replyTo, setReplyTo] = useState<
    ({ key: string } & ReturnType<typeof replyTarget>) | null
  >(null);
  const replying = replyTo?.key === issueKey ? replyTo : null;
  // Grows with its text until dragged; then that height, in every panel.
  const height = useResizableSize({
    key: 'relay.composerHeight',
    fallback: null,
    measure: () => input.current?.offsetHeight ?? 0,
    min: useTokenPx('--composer-input-h'),
    max: useTokenPx('--composer-input-resize-max-h'),
    edge: 'top',
  });
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const addComment = useMutation('issueCommentAdd');

  const send = () => {
    if (!draftAdf || isEmptyAdf(draftAdf)) return;
    setDraft(null);
    editor.current?.setContent(adfToEditor(null));
    void addComment.run({ key: issueKey, body: draftAdf });
  };

  useCommandHandler('issue.comment', ({ key }) => {
    if (key === issueKey) editor.current?.focus();
  });
  // Into the text, as a pasted file; `issue.attachFile` is the issue's own.
  useCommandHandler('comment.attachFile', ({ key }) => {
    if (key !== issueKey) return;
    void pickFiles()
      .then(attachFiles)
      .then((nodes) => {
        if (nodes.length > 0) editor.current?.insertNodes(nodes);
      });
  });
  useCommandHandler(
    'comment.reply',
    ({ key, id }) => {
      if (key !== issueKey) return;
      const comment = replyComment(comments, id ?? focusComment, mine);
      const target = replyTarget(comment, !!comment && mine(comment));
      if (target.author && written) {
        editor.current?.mention(target.author);
        return;
      }
      setReplyTo(comment && !written ? { key, ...target } : null);
      editor.current?.focus();
    },
    comments.length > 0,
  );

  return {
    /** The props of its `RichTextEditor`. */
    editor: {
      initial: draft?.key === issueKey ? draft.doc : adfToEditor(null),
      placeholder: composerPlaceholder(
        issueKey,
        replying?.to,
        inbox ? lastByOther(comments, mine)?.author?.name : undefined,
      ),
      editorRef: editor,
      onChange: (doc: RichNode) => {
        setDraft({ key: issueKey, doc });
        if (replying && !isEmptyAdf(editorToAdf(doc))) {
          setReplyTo(null);
          if (replying.author) editor.current?.mention(replying.author, true);
        }
      },
      onSubmit: send,
      onCancel: replying ? () => setReplyTo(null) : undefined,
      ...mentions,
      onFiles: attachFiles,
    },
    empty: !written,
    send,
    height,
    inputRef: input,
  };
}

export type IssueComposer = ReturnType<typeof useIssueComposer>;
