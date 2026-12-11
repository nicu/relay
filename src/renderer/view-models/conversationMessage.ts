// A conversation's rows as `ConversationMessagePresenter` draws them, and
// the menus around it: everything decided here, so the presenter only draws.

import { answerSources } from '../../shared/assistant';
import type { CommandId } from '../../shared/commands';
import type { FieldTarget } from '../../shared/field-suggestions';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { ChatBubbleAction, IconName } from '../primitives';
import {
  sourceRow,
  type ConversationEntryView,
  type SourceItemView,
} from './conversationEntries';
import { markdownBlocks, type ProseBlock } from './prose';

/** What a chat's rows can do, by message. */
export interface ConversationActions {
  apply: (id: string) => void;
  regenerate: (id: string) => void;
  discard: (id: string) => void;
  restore: (id: string) => void;
  startEdit: (id: string) => void;
  postAsComment: (id: string) => void;
  editQuestion: (id: string) => void;
  showField: (field: FieldTarget) => void;
  copy: (text: string) => void;
  runSkill: (skillId: string) => void;
  /** A stopped turn again: its skill, else its question. */
  continueStopped: (skillId?: string) => void;
  stop: () => void;
  openSettings: (fix: 'model' | 'repo' | undefined) => void;
}

/** Where the rows sit: what they can offer right now. */
export interface MessageContext {
  /** A turn is queued or running: no second one. */
  busy: boolean;
  /** The chat's issue: an answer can go to it. */
  issueKey?: string;
  /** A repository is linked: sources may name code. */
  hasRepos: boolean;
}

export interface MessageAction {
  label: string;
  onClick: () => void;
}

/** One note under an answer, for what became of its draft. */
export interface MessageEvent {
  testId: 'chat-suggested' | 'chat-discarded' | 'chat-outcome';
  icon: IconName;
  tone?: 'ok';
  text: string;
  action?: MessageAction;
}

/** An answer's footer tools; none: not offered. */
export interface AnswerTools {
  postAsComment?: () => void;
  edit: () => void;
  copy: () => void;
  /** Disabled while a turn is queued or running. */
  regenerate?: () => void;
  discard: () => void;
  /** A draft that is done with: Edit and Discard are disabled. */
  settled: boolean;
}

interface MessageBase {
  id: string;
  /** `data-message-kind`. */
  entryKind: ConversationEntryView['kind'];
  /** What it is, for the row's name. */
  label: string;
}

/** One row of a chat, ready to draw. */
export type MessageShape = MessageBase &
  (
    | { kind: 'held' }
    | { kind: 'stopped'; action: MessageAction }
    | {
        kind: 'question';
        pause?: string;
        /** A skill's name: the accent pill, in place of the words. */
        skill?: string;
        text: string;
        /** `text`, as drawn. */
        blocks: ProseBlock[];
        time: string;
        actions: ChatBubbleAction[];
      }
    | {
        kind: 'writing';
        title?: string;
        status: string;
        time: string;
        earlier: string[];
        /** The answer so far, as drawn. */
        blocks?: ProseBlock[];
        /** What it's on, until its first words. */
        current: string;
      }
    | { kind: 'failed'; error: string; action?: MessageAction }
    | {
        kind: 'answer';
        title?: string;
        time: string;
        dim: boolean;
        note?: string;
        text: string;
        /** `text`, as drawn: every web link's host shown (a model wrote it). */
        blocks: ProseBlock[];
        sources: { items: SourceItemView[]; plain: boolean } | null;
        primary?: MessageAction & { icon: IconName };
        event?: MessageEvent;
        tools: AnswerTools;
      }
  );

/** The failure's way out: what fixes it, else trying again. */
function failureAction(
  entry: Extract<ConversationEntryView, { kind: 'answer' }>,
  actions: ConversationActions,
  context: MessageContext,
): MessageAction | undefined {
  if (entry.fix) {
    return {
      label: entry.fix === 'repo' ? 'Add a repository…' : 'Choose a model…',
      onClick: () => actions.openSettings(entry.fix),
    };
  }
  return context.busy
    ? undefined
    : { label: 'Retry', onClick: () => actions.regenerate(entry.id) };
}

/** A field suggestion's Show: brings the issue's field forward. */
function showFieldOf(
  entry: Extract<ConversationEntryView, { kind: 'answer' }>,
  actions: ConversationActions,
  context: MessageContext,
) {
  const field = entry.draft?.field?.target;
  return field && context.issueKey ? () => actions.showField(field) : undefined;
}

/** What became of an answer's draft, as one note under its card. */
function draftEvent(
  entry: Extract<ConversationEntryView, { kind: 'answer' }>,
  actions: ConversationActions,
  context: MessageContext,
): MessageEvent | undefined {
  const draft = entry.draft;
  const field = draft?.field;
  if (field && draft.state === 'draft') {
    const show = showFieldOf(entry, actions, context);
    return {
      testId: 'chat-suggested',
      icon: 'check-circle',
      tone: 'ok',
      text: `Suggested in ${field.name}`,
      action: show && { label: 'Show', onClick: show },
    };
  }
  if (draft?.state === 'discarded') {
    return {
      testId: 'chat-discarded',
      icon: 'undo',
      text: field ? `${field.name} draft discarded` : 'Draft discarded',
      action: { label: 'Restore', onClick: () => actions.restore(entry.id) },
    };
  }
  if (draft?.outcome) {
    return {
      testId: 'chat-outcome',
      icon: 'check-circle',
      tone: 'ok',
      text: draft.outcome,
    };
  }
  return undefined;
}

/** An answer's card: its one primary button, its tools, its draft's note. */
function answerShape(
  entry: Extract<ConversationEntryView, { kind: 'answer' }>,
  actions: ConversationActions,
  context: MessageContext,
): MessageShape {
  const { id, draft } = entry;
  const base = { id, entryKind: entry.kind };
  if (entry.error) {
    return {
      ...base,
      kind: 'failed',
      label: `Assistant couldn’t answer, ${entry.age}`,
      error: entry.error,
      action: failureAction(entry, actions, context),
    };
  }
  const field = draft?.field;
  const waiting = draft?.state === 'draft';
  const discarded = draft?.state === 'discarded';
  // A comment draft still waiting posts from the primary button; a field
  // draft once discarded is used again from it (Restore).
  const primary: MessageAction | undefined =
    waiting && !field
      ? { label: draft.apply, onClick: () => actions.apply(id) }
      : discarded && field
        ? { label: `Use as ${field.name}`, onClick: () => actions.restore(id) }
        : undefined;
  // Drafts that are done with (applied, discarded) take no more edits.
  const settled = !!draft && !waiting;
  return {
    ...base,
    kind: 'answer',
    label: `Assistant answered, ${entry.age}`,
    title: entry.skill,
    time: entry.age,
    dim: discarded,
    note: entry.note,
    text: entry.text,
    blocks: markdownBlocks(entry.text, { revealLinkTargets: true }),
    sources: sourceRow(answerSources(entry.sources, context.hasRepos)),
    primary: primary && { ...primary, icon: field ? 'file' : 'comment' },
    event: draftEvent(entry, actions, context),
    tools: {
      postAsComment:
        context.issueKey && !draft
          ? () => actions.postAsComment(id)
          : undefined,
      edit: () => actions.startEdit(id),
      copy: () => actions.copy(entry.text),
      regenerate: context.busy ? undefined : () => actions.regenerate(id),
      discard: () => actions.discard(id),
      settled,
    },
  };
}

/** A question's actions: a skill runs again, words are edited or copied. */
function questionActions(
  entry: Extract<ConversationEntryView, { kind: 'user' }>,
  actions: ConversationActions,
  context: MessageContext,
): ChatBubbleAction[] {
  const { id, skillId } = entry;
  if (entry.skill) {
    return skillId && !context.busy
      ? [
          {
            icon: 'regenerate',
            label: 'Run again',
            onClick: () => actions.runSkill(skillId),
          },
        ]
      : [];
  }
  return [
    {
      icon: 'pencil',
      label: 'Edit',
      onClick: () => actions.editQuestion(id),
    },
    {
      icon: 'copy',
      label: 'Copy',
      onClick: () => actions.copy(entry.text),
    },
  ];
}

/** One entry of the thread, decided. */
export function messageShape(
  entry: ConversationEntryView,
  actions: ConversationActions,
  context: MessageContext,
): MessageShape {
  const { id, kind: entryKind } = entry;
  switch (entry.kind) {
    case 'handoff':
      return { id, entryKind, kind: 'held', label: 'Opened in another app' };
    case 'repoQuestion':
      return {
        id,
        entryKind,
        kind: 'held',
        label: 'Assistant asks which repository to read',
      };
    case 'targetQuestion':
      return {
        id,
        entryKind,
        kind: 'held',
        label: 'Assistant asks which issue this is for',
      };
    case 'stopped':
      return {
        id,
        entryKind,
        kind: 'stopped',
        label: 'Stopped',
        action: {
          label: 'Continue',
          onClick: () => actions.continueStopped(entry.skillId),
        },
      };
    case 'user':
      return {
        id,
        entryKind,
        kind: 'question',
        label: `You ${entry.skill ? `ran ${entry.skill}` : 'asked'}, ${entry.age}`,
        pause: entry.pause,
        skill: entry.skill,
        text: entry.text,
        blocks: markdownBlocks(entry.text),
        time: entry.age,
        actions: questionActions(entry, actions, context),
      };
    case 'turn':
      return {
        id,
        entryKind,
        kind: 'writing',
        label: 'Assistant is writing',
        title: entry.skill,
        status: entry.state === 'queued' ? 'will answer next' : 'writing…',
        time: entry.elapsed,
        earlier: entry.earlier,
        blocks: entry.text ? markdownBlocks(entry.text) : undefined,
        current: entry.current,
      };
    case 'answer':
      return answerShape(entry, actions, context);
  }
}

/** What an answer's menu needs beyond the rows' context. */
export interface AnswerMenuContext extends MessageContext {
  /** The shown chat's newest waiting draft: its keys show on it alone. */
  waitingId?: string;
  /** Its newest answer, likewise. */
  lastId?: string;
  acceleratorFor: (id: CommandId) => string | undefined;
}

/**
 * An answer's menu: what puts it to use (Show, Apply, Post) | Edit,
 * Regenerate | Discard (or Restore) | Copy text. A separator first or doubled
 * is dropped as the menu draws.
 */
export function answerMenu(
  entry: Extract<ConversationEntryView, { kind: 'answer' }>,
  actions: ConversationActions,
  context: AnswerMenuContext,
): MenuEntry[] {
  const { id, draft } = entry;
  const field = draft?.field;
  const drafting = draft?.state === 'draft';
  const showField = showFieldOf(entry, actions, context);
  // Keys act on the newest waiting draft and the newest answer: shown only
  // on that one.
  const shownDraft = id === context.waitingId;
  const key = (command: CommandId, on: boolean) =>
    on ? context.acceleratorFor(command) : undefined;
  return [
    { header: entry.skill ?? 'Answer' },
    ...(field && drafting && showField
      ? [{ label: `Show in ${field.name}`, run: showField }]
      : []),
    ...(drafting && !field
      ? [
          {
            label: draft.apply,
            accelerator: key('assistant.applyReplyDraftSelected', shownDraft),
            run: () => actions.apply(id),
          },
        ]
      : []),
    ...(!draft && context.issueKey
      ? [{ label: 'Post as comment', run: () => actions.postAsComment(id) }]
      : []),
    { separator: true },
    ...(drafting || !draft
      ? [
          {
            label: 'Edit',
            accelerator: key('assistant.editReplyDraftSelected', shownDraft),
            run: () => actions.startEdit(id),
          },
        ]
      : []),
    // Like its button: no second turn while one is queued or running.
    context.busy
      ? {
          label: 'Stop',
          accelerator: key('assistant.stopSelected', true),
          run: actions.stop,
        }
      : {
          label: 'Regenerate',
          accelerator: key(
            'assistant.regenerateSelected',
            id === context.lastId,
          ),
          run: () => actions.regenerate(id),
        },
    { separator: true },
    ...(drafting || !draft
      ? [
          {
            label: 'Discard',
            accelerator: key('assistant.discardReplyDraftSelected', shownDraft),
            run: () => actions.discard(id),
          },
        ]
      : draft?.state === 'discarded'
        ? [{ label: 'Restore', run: () => actions.restore(id) }]
        : []),
    { separator: true },
    { label: 'Copy text', run: () => actions.copy(entry.text) },
  ];
}
