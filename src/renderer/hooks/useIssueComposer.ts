import { useEffect, useRef, useState } from 'react';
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
import { markdownAdf } from '../../shared/markdown-adf';
import { useAttachFiles } from '../data/useAttachFiles';
import { useMutation } from '../data/useMutation';
import type { RichTextEditorHandle } from '../primitives';
import { pickFiles } from './pickFiles';
import { useCommandHandler } from './useCommands';
import { useMentions } from './useMentions';

/** The comment a reply box sits under, and whom it mentions. */
type Replying = { key: string; id: string } & ReturnType<typeof replyTarget>;

/**
 * The comments being written on an issue: the box at the end of its
 * Comments tab, and the reply box one comment has open under it. Each is
 * kept per issue while shown. Handles `issues.comment`, `comments.attachFile`
 * and `comments.reply`, which stay handled while neither box is drawn:
 * `onShowComments` brings the Comments tab up first. Jira's API has no
 * threads, so a reply is a comment that mentions the person: the empty box
 * says whom it answers and takes the mention with the first thing typed.
 */
export function useIssueComposer({
  issueKey,
  inbox,
  comments,
  mine,
  focusComment,
  onShowComments,
}: {
  issueKey: string;
  /** Inbox's item: it says Reply to the last person, not Comment on. */
  inbox: boolean;
  comments: IssueComment[];
  mine: (comment: IssueComment) => boolean;
  /** The comment Inbox opened at: what a reply answers unless told. */
  focusComment: string | null;
  /** Shows the Comments tab, where both boxes are. */
  onShowComments: () => void;
}) {
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const addComment = useMutation('issueCommentAdd');

  const [draft, setDraft] = useState<{ key: string; doc: RichNode } | null>(
    null,
  );
  const draftAdf = draft?.key === issueKey ? editorToAdf(draft.doc) : null;
  const written = !!draftAdf && !isEmptyAdf(draftAdf);
  const editor = useRef<RichTextEditorHandle>(null);
  // `issues.comment` from another tab: focus once the box has drawn.
  const [focusWanted, setFocusWanted] = useState(false);
  // oxlint-disable-next-line react/exhaustive-deps -- after every render on purpose: the box may draw renders later; the guard stops it once focused
  useEffect(() => {
    if (!focusWanted || !editor.current) return;
    setFocusWanted(false);
    editor.current.focus();
  });

  const [replyTo, setReplyTo] = useState<Replying | null>(null);
  const replying = replyTo?.key === issueKey ? replyTo : null;
  const [replyDraft, setReplyDraft] = useState<RichNode | null>(null);
  const replyAdf = replying && replyDraft ? editorToAdf(replyDraft) : null;
  const replyWritten = !!replyAdf && !isEmptyAdf(replyAdf);
  const replyEditor = useRef<RichTextEditorHandle>(null);
  // Its author's mention went in with the first thing typed.
  const mentioned = useRef(false);

  const send = () => {
    if (!draftAdf || isEmptyAdf(draftAdf)) return;
    setDraft(null);
    editor.current?.setContent(adfToEditor(null));
    void addComment.run({ key: issueKey, body: draftAdf });
  };

  const closeReply = () => {
    setReplyTo(null);
    setReplyDraft(null);
  };
  const sendReply = () => {
    if (!replyAdf || isEmptyAdf(replyAdf)) return;
    closeReply();
    void addComment.run({ key: issueKey, body: replyAdf });
  };

  useCommandHandler('issues.comment', ({ key, text }) => {
    if (key !== issueKey) return;
    onShowComments();
    // A drafted comment (Comment for QA…): in the box, to edit and send.
    if (text !== undefined) {
      const doc = adfToEditor(markdownAdf(text));
      setDraft({ key: issueKey, doc });
      editor.current?.setContent(doc);
    }
    if (editor.current) editor.current.focus();
    else setFocusWanted(true);
  });
  // Into the text being written (a reply's, else the box's), as a pasted
  // file; `issues.attachFile` is the issue's own.
  useCommandHandler('comments.attachFile', ({ key }) => {
    if (key !== issueKey) return;
    const into = replying ? replyEditor : editor;
    void pickFiles()
      .then(attachFiles)
      .then((nodes) => {
        if (nodes.length > 0) into.current?.insertNodes(nodes);
      });
  });
  useCommandHandler(
    'comments.reply',
    ({ key, id }) => {
      if (key !== issueKey) return;
      const comment = replyComment(comments, id ?? focusComment, mine);
      if (!comment) return;
      onShowComments();
      if (replying?.id === comment.id) {
        replyEditor.current?.focus();
        return;
      }
      const target = replyTarget(comment, mine(comment));
      // Text already written moves with the box and mentions this one too.
      if (replyWritten && target.author) {
        mentioned.current = true;
        replyEditor.current?.mention(target.author);
      } else {
        setReplyDraft(null);
        mentioned.current = false;
      }
      setReplyTo({ key, id: comment.id, ...target });
    },
    comments.length > 0,
  );

  return {
    /** The props of the box's `RichTextEditor`. */
    editor: {
      initial: draft?.key === issueKey ? draft.doc : adfToEditor(null),
      placeholder: composerPlaceholder(
        issueKey,
        undefined,
        inbox ? lastByOther(comments, mine)?.author?.name : undefined,
      ),
      editorRef: editor,
      onChange: (doc: RichNode) => setDraft({ key: issueKey, doc }),
      onSubmit: send,
      ...mentions,
      onFiles: attachFiles,
    },
    empty: !written,
    send,
    /** The open reply box, under the comment `id`; none when closed. */
    reply: replying && {
      id: replying.id,
      editor: {
        initial: replyDraft ?? adfToEditor(null),
        placeholder: composerPlaceholder(issueKey, replying.to, undefined),
        editorRef: replyEditor,
        onChange: (doc: RichNode) => {
          setReplyDraft(doc);
          if (
            !mentioned.current &&
            replying.author &&
            !isEmptyAdf(editorToAdf(doc))
          ) {
            mentioned.current = true;
            replyEditor.current?.mention(replying.author, true);
          }
        },
        onSubmit: sendReply,
        onCancel: closeReply,
        ...mentions,
        onFiles: attachFiles,
      },
      empty: !replyWritten,
      send: sendReply,
      close: closeReply,
    },
  };
}

export type IssueComposer = ReturnType<typeof useIssueComposer>;
