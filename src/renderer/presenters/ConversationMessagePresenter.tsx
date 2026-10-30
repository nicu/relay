import type { MouseEvent, ReactNode } from 'react';
import {
  Button,
  ChatAnswer,
  ChatAnswerDivider,
  ChatAnswerTools,
  ChatBubble,
  ChatDivider,
  EventBlock,
  Loader,
  Note,
  SourceRow,
  Text,
  ToolButton,
  type IssueLinkActions,
} from '../primitives';
import type {
  ConversationEntryView,
  SourceItemView,
} from '../view/assistantShape';
import type { IssueRefView } from './IssueKeyPresenter';
import { MarkdownPresenter, type RenderAttachment } from './MarkdownPresenter';
import styles from './ConversationMessagePresenter.module.css';

interface ConversationMessagePresenterProps {
  view: ConversationEntryView;
  /** Its list's keyboard cursor is on it. */
  focused?: boolean;
  /** An answer's sources row (`sourceRow`); none: nothing read. */
  sources?: { items: SourceItemView[]; plain: boolean } | null;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  /**
   * Draws a file the answer names, as a comment does (`AttachmentRefPresenter`);
   * a quiet chip without it.
   */
  renderAttachment?: RenderAttachment;
  /** What Relay holds of each key in the text: drawn as rows draw keys. */
  issueRef?: (key: string) => IssueRefView | undefined;
  /** Being edited: the editor (with Save and Cancel) in place of the text. */
  editor?: ReactNode;
  /** The Assistant page's chat: the answer's prose a step larger. */
  page?: boolean;
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  // ── A question ────────────────────────────────────────────────────────
  /** Puts the question's words back in the composer. */
  onEditQuestion?: () => void;
  /** A recipe run: runs it again in this chat. */
  onRunAgain?: () => void;
  // ── An answer ─────────────────────────────────────────────────────────
  /** Copies the question's or the answer's text. */
  onCopy?: () => void;
  /** Posts the answer, or its comment draft, as a comment on the issue. */
  onPostAsComment?: () => void;
  /** Posts a comment draft or saves a draft to its target. */
  onApply?: () => void;
  onEdit?: () => void;
  /** None while a turn is queued or running: the tool shows disabled. */
  onRegenerate?: () => void;
  onDiscard?: () => void;
  /** A discarded draft back (in its field, for a field's). */
  onRestore?: () => void;
  /** A field suggestion's Show: brings the issue's field forward. */
  onShowField?: () => void;
  /** Settings › Model, on the row that fixes a failure. */
  onOpenSettings?: () => void;
  // ── The turn in progress, and one stopped ─────────────────────────────
  onStop?: () => void;
  onContinue?: () => void;
  /** A `repoQuestion` row: the question itself (`RepoQuestionContainer`). */
  repoQuestion?: ReactNode;
  /** A `handoff` row: the note (`ConversationHandoffContainer`). */
  handoff?: ReactNode;
  /** An answer's proposed rule, under its card (`RuleCardContainer`). */
  ruleCard?: ReactNode;
  /** The tools the turn called, with their timing (`TurnCallsContainer`). */
  calls?: ReactNode;
}

/**
 * One turn of a chat with the Assistant (reference/assistant-current §2),
 * a row of a thread list; the side panel and the Assistant page draw the
 * same. The user's words in a bubble on the right with `time · Edit ·
 * Copy` (a recipe run as an accent pill with `time · Run again`); an
 * answer as a card (`ChatAnswer`) with its sources row and its action
 * footer: one primary button only when the answer has a target (Post as
 * comment; `Use as <field>` for a discarded field draft), then Post as
 * comment, Edit, Copy, Regenerate and Discard as icon tools, every one
 * always shown. While it's written, the footer holds only Stop. What
 * happened to it is a system event under it, never boxed: `Suggested in
 * Description · Show`, `… draft discarded · Restore`, `Posted as a
 * comment`; a failure is a red one with Retry; a stopped turn `Stopped ·
 * Continue`. A rule the answer proposed is its card under it (`ruleCard`).
 */
export function ConversationMessagePresenter({
  view,
  focused,
  sources,
  linkFor,
  onOpenUrl,
  renderAttachment,
  issueRef,
  editor,
  page,
  onContextMenu,
  onEditQuestion,
  onRunAgain,
  onCopy,
  onPostAsComment,
  onApply,
  onEdit,
  onRegenerate,
  onDiscard,
  onRestore,
  onShowField,
  onOpenSettings,
  onStop,
  onContinue,
  repoQuestion,
  handoff,
  ruleCard,
  calls,
}: ConversationMessagePresenterProps) {
  const row = (label: string, children: ReactNode) => (
    <EventBlock
      unread={false}
      quiet
      focused={focused}
      label={label}
      onContextMenu={onContextMenu}
    >
      <div className={styles.message}>{children}</div>
    </EventBlock>
  );

  if (view.kind === 'handoff') {
    return row('Opened in another app', handoff);
  }

  if (view.kind === 'repoQuestion') {
    return row('Assistant asks which repository to read', repoQuestion);
  }

  if (view.kind === 'stopped') {
    return row(
      'Stopped',
      <ChatDivider
        icon="stop"
        action={onContinue && { label: 'Continue', onClick: onContinue }}
      >
        Stopped
      </ChatDivider>,
    );
  }

  if (view.kind === 'user') {
    return row(
      `You ${view.recipe ? `ran ${view.recipe}` : 'asked'}, ${view.age}`,
      <>
        {view.pause && <ChatDivider>{view.pause}</ChatDivider>}
        {view.recipe ? (
          <ChatBubble
            ran
            time={view.age}
            actions={
              onRunAgain
                ? [
                    {
                      icon: 'regenerate',
                      label: 'Run again',
                      onClick: onRunAgain,
                    },
                  ]
                : []
            }
          >
            {view.recipe}
          </ChatBubble>
        ) : (
          <ChatBubble
            time={view.age}
            actions={[
              ...(onEditQuestion
                ? [
                    {
                      icon: 'pencil' as const,
                      label: 'Edit',
                      onClick: onEditQuestion,
                    },
                  ]
                : []),
              ...(onCopy
                ? [{ icon: 'copy' as const, label: 'Copy', onClick: onCopy }]
                : []),
            ]}
          >
            <MarkdownPresenter
              text={view.text}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              issueRef={issueRef}
            />
          </ChatBubble>
        )}
      </>,
    );
  }

  if (view.kind === 'turn') {
    return row(
      'Assistant is writing',
      <ChatAnswer
        title={view.recipe}
        status={view.state === 'queued' ? 'will answer next' : 'writing…'}
        time={view.elapsed}
        roomy={page}
        footer={
          onStop && (
            <Button variant="default" size="xs" lead="stop" onClick={onStop}>
              Stop
            </Button>
          )
        }
      >
        {view.earlier.length > 0 && (
          <ol className={styles.steps}>
            {view.earlier.map((step, index) => (
              <li key={index}>
                <Text variant="detailFaint">{step}</Text>
              </li>
            ))}
          </ol>
        )}
        {calls}
        {
          // The answer as it's written; until its first words, what it's on.
          view.text ? (
            <MarkdownPresenter
              text={view.text}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              issueRef={issueRef}
              renderAttachment={renderAttachment}
            />
          ) : (
            <div aria-live="polite">
              <Loader size="inline" label={view.current} />
            </div>
          )
        }
      </ChatAnswer>,
    );
  }

  // A failure: a red note between turns, with what fixes it.
  if (view.error) {
    const fix =
      view.fix && onOpenSettings
        ? {
            label:
              view.fix === 'repo' ? 'Add a repository…' : 'Choose a model…',
            onClick: onOpenSettings,
          }
        : onRegenerate && { label: 'Retry', onClick: onRegenerate };
    return row(
      `Assistant couldn’t answer, ${view.age}`,
      <ChatDivider icon="warning" tone="bad" action={fix || undefined}>
        {view.error}
      </ChatDivider>,
    );
  }

  const draft = view.draft;
  const field = draft?.field;
  const waiting = draft?.state === 'draft';
  const discarded = draft?.state === 'discarded';
  // A comment draft still waiting posts from the primary button; a field
  // draft once discarded is used again from it (Restore).
  const primary =
    waiting && !field && onApply
      ? { label: draft.apply, onClick: onApply }
      : discarded && field && onRestore
        ? { label: `Use as ${field.name}`, onClick: onRestore }
        : null;
  const postsAsPrimary = !!primary && !field;

  // What became of its draft: one note under the card.
  let event: ReactNode = null;
  if (field && waiting) {
    event = (
      <ChatDivider
        icon="check-circle"
        tone="ok"
        action={onShowField && { label: 'Show', onClick: onShowField }}
      >
        Suggested in {field.name}
      </ChatDivider>
    );
  } else if (discarded) {
    event = (
      <ChatDivider
        icon="undo"
        action={onRestore && { label: 'Restore', onClick: onRestore }}
      >
        {field ? `${field.name} draft discarded` : 'Draft discarded'}
      </ChatDivider>
    );
  } else if (draft?.outcome) {
    event = (
      <ChatDivider icon="check-circle" tone="ok">
        {draft.outcome}
      </ChatDivider>
    );
  }

  // Drafts that are done with (applied, discarded) take no more edits.
  const settled = !!draft && !waiting;
  const footer = !editor && (
    <>
      {primary && (
        <Button
          variant="primary"
          size="xs"
          lead={field ? 'file' : 'comment'}
          onClick={primary.onClick}
        >
          {primary.label}
        </Button>
      )}
      <ChatAnswerTools>
        {onPostAsComment && !postsAsPrimary && !field && !settled && (
          <ToolButton
            size="chat"
            icon="comment"
            label="Post as comment"
            onClick={onPostAsComment}
          />
        )}
        {onEdit && (
          <ToolButton
            size="chat"
            icon="pencil"
            label="Edit"
            disabled={settled}
            onClick={onEdit}
          />
        )}
        {onCopy && (
          <ToolButton size="chat" icon="copy" label="Copy" onClick={onCopy} />
        )}
        <ToolButton
          size="chat"
          icon="regenerate"
          label="Regenerate"
          disabled={!onRegenerate}
          onClick={onRegenerate}
        />
        {onDiscard && (
          <>
            <ChatAnswerDivider />
            <ToolButton
              size="chat"
              icon="trash"
              label="Discard"
              disabled={settled}
              onClick={onDiscard}
            />
          </>
        )}
      </ChatAnswerTools>
    </>
  );

  return row(
    `Assistant answered, ${view.age}`,
    <>
      <ChatAnswer
        title={view.recipe}
        time={view.age}
        dim={discarded}
        roomy={page}
        sources={
          sources && <SourceRow items={sources.items} plain={sources.plain} />
        }
        footer={footer}
      >
        {view.note && <Note icon="info">{view.note}</Note>}
        {
          // Editing: the editor; else the answer itself (`editor` may be
          // false, not only undefined).
          editor || (
            <MarkdownPresenter
              text={view.text}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              issueRef={issueRef}
              renderAttachment={renderAttachment}
              revealLinkTargets
            />
          )
        }
        {calls}
      </ChatAnswer>
      {event}
      {ruleCard}
    </>,
  );
}
