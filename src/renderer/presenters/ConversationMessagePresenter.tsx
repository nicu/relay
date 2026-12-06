import type { MouseEvent, ReactNode } from 'react';
import {
  Button,
  ChatAnswer,
  ChatAnswerTools,
  ChatBubble,
  ChatDivider,
  Divider,
  EventBlock,
  Loader,
  Note,
  SourceRow,
  Text,
  ToolButton,
  type IssueLinkActions,
} from '../primitives';
import type { MessageShape } from '../view-models/conversationMessage';
import type { IssueRefView } from '../view-models/issueKey';
import { ProsePresenter } from './ProsePresenter';
import type { RenderAttachment } from '../view-models/prose';
import styles from './ConversationMessagePresenter.module.css';

interface ConversationMessagePresenterProps {
  /** The row, decided (`messageShape`). */
  shape: MessageShape;
  /** Its list's keyboard cursor is on it. */
  focused?: boolean;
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
  /**
   * A row another container holds: a repository question, a handoff; in a
   * turn being written, its approval.
   */
  held?: ReactNode;
  /** An answer's proposed rule, under its card (`RuleCardContainer`). */
  ruleCard?: ReactNode;
  /** The tools the turn called, with their timing (`TurnCallsContainer`). */
  calls?: ReactNode;
}

/**
 * One turn of a chat with the Assistant (reference/assistant-current §2),
 * a row of a thread list; the side panel and the Assistant page draw the
 * same. The user's words in a bubble on the right with `time · Edit ·
 * Copy` (a skill run as an accent pill with `time · Run again`); an
 * answer as a card (`ChatAnswer`) with its sources row and its action
 * footer: one primary button only when the answer has a target (Post as
 * comment; `Use as <field>` for a discarded field draft), then Post as
 * comment, Edit, Copy, Regenerate and Discard as icon tools, every one
 * always shown. While it's written, it has no footer: the composer's
 * Stop · Esc stops it. What
 * happened to it is a system event under it, never boxed: `Suggested in
 * Description · Show`, `… draft discarded · Restore`, `Posted as a
 * comment`; a failure is a red one with Retry; a stopped turn `Stopped ·
 * Continue`. A rule the answer proposed is its card under it (`ruleCard`).
 */
export function ConversationMessagePresenter({
  shape,
  focused,
  linkFor,
  onOpenUrl,
  renderAttachment,
  issueRef,
  editor,
  page,
  onContextMenu,
  held,
  ruleCard,
  calls,
}: ConversationMessagePresenterProps) {
  const row = (children: ReactNode) => (
    <EventBlock
      testId={{
        id: 'chat-message',
        'data-message-id': shape.id,
        'data-message-kind': shape.entryKind,
      }}
      unread={false}
      quiet
      focused={focused}
      label={shape.label}
      onContextMenu={onContextMenu}
    >
      <div className={styles.message}>{children}</div>
    </EventBlock>
  );

  switch (shape.kind) {
    case 'held':
      return row(held);

    case 'stopped':
      return row(
        <ChatDivider testId="chat-stopped" icon="stop" action={shape.action}>
          Stopped
        </ChatDivider>,
      );

    case 'question':
      return row(
        <>
          {shape.pause && (
            <ChatDivider testId="chat-pause">{shape.pause}</ChatDivider>
          )}
          {shape.skill ? (
            <ChatBubble
              testId="chat-question"
              ran
              time={shape.time}
              actions={shape.actions}
            >
              {shape.skill}
            </ChatBubble>
          ) : (
            <ChatBubble
              testId="chat-question"
              time={shape.time}
              actions={shape.actions}
            >
              <ProsePresenter
                blocks={shape.blocks}
                linkFor={linkFor}
                onOpenUrl={onOpenUrl}
                issueRef={issueRef}
              />
            </ChatBubble>
          )}
        </>,
      );

    case 'writing':
      return row(
        <ChatAnswer
          testId="chat-answer"
          title={shape.title}
          status={shape.status}
          time={shape.time}
          roomy={page}
        >
          {shape.earlier.length > 0 && (
            <ol className={styles.steps}>
              {shape.earlier.map((step, index) => (
                <li key={index}>
                  <Text testId="chat-answer-step" variant="detailFaint">
                    {step}
                  </Text>
                </li>
              ))}
            </ol>
          )}
          {calls}
          {
            // What the agent waits for the user to allow (an approval).
            held
          }
          {
            // The answer as it's written; until its first words, what it's on.
            shape.blocks ? (
              <ProsePresenter
                blocks={shape.blocks}
                linkFor={linkFor}
                onOpenUrl={onOpenUrl}
                issueRef={issueRef}
                renderAttachment={renderAttachment}
              />
            ) : (
              <div aria-live="polite">
                <Loader
                  testId="chat-answer-progress"
                  size="inline"
                  label={shape.current}
                />
              </div>
            )
          }
        </ChatAnswer>,
      );

    case 'failed':
      return row(
        <ChatDivider
          testId="chat-error"
          icon="warning"
          tone="bad"
          action={shape.action}
        >
          {shape.error}
        </ChatDivider>,
      );

    case 'answer': {
      const { primary, event, tools } = shape;
      const footer = !editor && (
        <>
          {primary && (
            <Button
              testId="chat-answer-primary"
              variant="primary"
              size="xs"
              lead={primary.icon}
              onClick={primary.onClick}
            >
              {primary.label}
            </Button>
          )}
          <ChatAnswerTools>
            {tools.postAsComment && (
              <ToolButton
                testId="chat-answer-post-as-comment"
                size="header"
                icon="comment"
                label="Post as comment"
                onClick={tools.postAsComment}
              />
            )}
            <ToolButton
              testId="chat-answer-edit"
              size="header"
              icon="pencil"
              label="Edit"
              disabled={tools.settled}
              onClick={tools.edit}
            />
            <ToolButton
              testId="chat-answer-copy"
              size="header"
              icon="copy"
              label="Copy"
              onClick={tools.copy}
            />
            <ToolButton
              testId="chat-answer-regenerate"
              size="header"
              icon="regenerate"
              label="Regenerate"
              disabled={!tools.regenerate}
              onClick={tools.regenerate}
            />
            <Divider vertical />
            <ToolButton
              testId="chat-answer-discard"
              size="header"
              icon="trash"
              label="Discard"
              disabled={tools.settled}
              onClick={tools.discard}
            />
          </ChatAnswerTools>
        </>
      );
      return row(
        <>
          <ChatAnswer
            testId="chat-answer"
            title={shape.title}
            time={shape.time}
            dim={shape.dim}
            roomy={page}
            sources={
              shape.sources && (
                <SourceRow
                  testId="chat-answer-sources"
                  items={shape.sources.items}
                  plain={shape.sources.plain}
                />
              )
            }
            footer={footer}
          >
            {shape.note && (
              <Note testId="chat-answer-note" icon="info">
                {shape.note}
              </Note>
            )}
            {
              // Editing: the editor; else the answer itself (`editor` may be
              // false, not only undefined).
              editor || (
                <ProsePresenter
                  blocks={shape.blocks}
                  linkFor={linkFor}
                  onOpenUrl={onOpenUrl}
                  issueRef={issueRef}
                  renderAttachment={renderAttachment}
                />
              )
            }
            {calls}
          </ChatAnswer>
          {event && (
            <ChatDivider
              testId={event.testId}
              icon={event.icon}
              tone={event.tone}
              action={event.action}
            >
              {event.text}
            </ChatDivider>
          )}
          {ruleCard}
        </>,
      );
    }
  }
}
