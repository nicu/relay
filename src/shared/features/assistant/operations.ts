// The Assistant (docs/assistant.md): the model, linked repositories,
// conversations and their questions (main), and where the chat shows
// (window). Skills' own commands are the skills feature's, Open in… the
// agents feature's.

import { z } from 'zod';
import { checkedBy, command, noInput, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import { AGENT_TARGETS, isAgentTarget } from '../../agents';
import { isRichFieldId } from '../../rich-fields';
import type { RepoStatus } from '../../assistant';
import type { ModelDownload } from '../../builtin-models';
import type { ConversationScope, WorkScope } from '../../conversations';
import type { IssueFieldAssistant } from '../../field-suggestions';

/** One of the outside AI apps (`AGENT_TARGETS`). */
export const agentTarget = checkedBy(isAgentTarget, 'an outside AI app');

/** Which repositories a chat reads (`RepoChoice`). */
export const repoChoice = z.union([
  z.literal('auto'),
  z.literal('all'),
  z.array(z.string()),
]);

/** What started a turn (`TurnOrigin`). */
export const turnOrigin = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('app') }),
  z.object({ kind: z.literal('rule'), ruleId: z.string() }),
  z.object({ kind: z.literal('schedule'), ruleId: z.string() }),
]);

/** A chat's scope, taken as given (no guard decides one yet). */
export const conversationScope = typed<ConversationScope>();

/** The description, or a rich-text field by its id (`FieldTarget`). */
const fieldTarget = z.union([
  z.literal('description'),
  checkedBy(isRichFieldId, 'a rich-text field id'),
]);

const messageId = z.string();
const ran = typed<{ conversationId: string; turnId: string }>();
/** A Built-in model by id, else the one chosen in Settings › Model. */
const model = z.object({ id: z.string().optional() }).optional();

export const ASSISTANT_COMMANDS = {
  // Assistant (docs/assistant.md): the model.
  /** Reaches the model endpoint; lists its models when it can, and says whether a key is stored. */
  'assistant.testConnection': command({
    host: 'main',
    title: 'Test model connection',
    input: noInput,
    output: typed<{
      ok: boolean;
      models?: string[];
      error?: string;
      hasKey: boolean;
    }>(),
  }),
  /** Stores (or with null, clears) the endpoint's API key in the keychain. */
  'assistant.setApiKey': command({
    host: 'main',
    title: 'Set model API key',
    // Anything but a string clears it, as before.
    input: z.object({ key: z.string().nullable().catch(null) }),
  }),
  /**
   * Has the model server load the model now (a one-token request), so the
   * next question doesn't wait for it; at most every few minutes, never
   * while a turn runs. A chat coming into view runs it.
   */
  'assistant.warmUp': command({
    host: 'main',
    title: 'Load the model',
    input: noInput,
  }),
  /**
   * Downloads a Built-in model (`id`, else the one chosen in Settings ›
   * Model), resuming a paused one; progress in store `assistant.models`.
   * Resolves with where it ended: ready, paused, failed, or (demo mode)
   * absent and recorded.
   */
  'assistant.downloadModel': command({
    host: 'main',
    title: 'Download built-in model',
    palette: {
      section: 'assistant',
      keywords: 'gemma local offline llm resume',
    },
    input: model,
    output: typed<ModelDownload>(),
  }),
  /** Pauses a Built-in model's download; its partial file stays to resume. */
  'assistant.pauseModelDownload': command({
    host: 'main',
    title: 'Pause built-in model download',
    palette: { section: 'assistant', keywords: 'gemma local offline llm' },
    input: model,
  }),
  /** Removes a Built-in model's file (or partial file) from this computer. */
  'assistant.removeModel': command({
    host: 'main',
    title: 'Remove built-in model',
    palette: {
      section: 'assistant',
      keywords: 'gemma local offline llm delete disk space',
    },
    input: model,
  }),

  // Assistant v2: repositories (main; preference `repositories`).
  /**
   * Adds a repository: asks for its folder in the native dialog (never a
   * path from the caller), named after the folder; returns its id, or null
   * when the dialog was cancelled.
   */
  'assistant.addRepository': command({
    host: 'main',
    title: 'Add repository…',
    palette: { section: 'assistant', keywords: 'code folder link git' },
    input: noInput,
    output: typed<{ id: string } | null>(),
  }),
  /** Renames a repository (its name prefixes its paths in code tools). */
  'assistant.updateRepository': command({
    host: 'main',
    title: 'Change repository',
    input: z.object({
      id: z.string(),
      change: z.object({ name: z.string().optional() }),
    }),
  }),
  /** Asks for another folder for a repository (Change…). */
  'assistant.pickRepositoryFolder': command({
    host: 'main',
    title: 'Change repository folder…',
    input: z.object({ id: z.string() }),
  }),
  'assistant.removeRepository': command({
    host: 'main',
    title: 'Remove repository',
    input: z.object({ id: z.string() }),
  }),
  /** Each repository's folder state now, by id. */
  'assistant.repositoryStatus': command({
    host: 'main',
    title: 'Check repositories',
    input: noInput,
    output: typed<Record<string, RepoStatus>>(),
  }),

  // Assistant v2: conversations (main). Progress is store `assistant.turns`;
  // conversations and messages are the `conversation*` queries.
  /**
   * Starts a chat: about what it tags (`tags`, and the keys `text` names),
   * with a scope that is no issue (a rule, a project, My work). With
   * `skillId` or `text` its first turn starts too.
   */
  'assistant.startChat': command({
    host: 'main',
    title: 'Start chat',
    input: z.object({
      tags: z.array(z.string()).optional(),
      scope: conversationScope.optional(),
      title: z.string().optional(),
      repos: repoChoice.optional(),
      skillId: z.string().optional(),
      text: z.string().optional(),
      origin: turnOrigin.optional(),
    }),
    output: typed<{ conversationId: string; turnId?: string }>(),
  }),
  /** Asks a follow-up in plain words; queues a turn. */
  'assistant.send': command({
    host: 'main',
    title: 'Ask the Assistant',
    input: z.object({ conversationId: z.string(), text: z.string() }),
    output: typed<{ turnId: string }>(),
  }),
  /**
   * Runs a skill: in `conversationId`, else in a new chat with `scope`
   * (issues and an epic become its tags). `issueKey`: the issue it runs on,
   * tagged in the request and made the chat's target; without one, the
   * chat's target (its only tag, or the one picked), else it asks which
   * (`targetQuestion`). Rules run it headless with their `origin`. Returns
   * where it runs.
   */
  'assistant.runSkill': command({
    host: 'main',
    title: 'Run skill',
    input: z.object({
      skillId: z.string(),
      conversationId: z.string().optional(),
      issueKey: z.string().optional(),
      /**
       * The text it runs on (a selection in the issue), quoted in its
       * request; a change-set skill reads it.
       */
      text: z.string().optional(),
      scope: typed<WorkScope | ConversationScope>().optional(),
      repos: repoChoice.optional(),
      origin: turnOrigin.optional(),
    }),
    output: ran,
  }),
  /** Stops the conversation's queued or running turn. */
  'assistant.stop': command({
    host: 'main',
    title: 'Stop Assistant',
    input: z.object({ conversationId: z.string() }),
  }),
  /** Asks again for an answer (its turn's request), as a new answer. */
  'assistant.regenerate': command({
    host: 'main',
    title: 'Regenerate',
    input: z.object({ messageId }),
    output: typed<{ turnId: string }>(),
  }),
  /**
   * Applies an answer's draft to its target: posts it as a comment, or saves
   * it to the description or the field (outbox), with the user's edit
   * `text` if given; marks it posted or saved. From a window it's one undo
   * step: undo takes the write back and the draft returns.
   */
  'assistant.applyReplyDraft': command({
    host: 'main',
    title: 'Apply reply draft',
    input: z.object({ messageId, text: z.string().optional() }),
  }),
  /**
   * An answer's own action (reference/assistant §1.4): posts a plain answer
   * as a comment on its chat's issue (`issueCommentAdd`, through the outbox;
   * undoable from a window). Needs no window.
   */
  'assistant.postAnswer': command({
    host: 'main',
    title: 'Post answer as comment',
    input: z.object({ messageId }),
  }),
  /**
   * A repository question (docs/assistant.md › Repositories): read these
   * repositories (or `all`, those linked later too) in this conversation;
   * the pick is ticked the next time a chat on the project asks
   * (preference `projectRepos`). Its paused turn runs.
   */
  'assistant.answerRepoQuestion': command({
    host: 'main',
    title: 'Use repository',
    input: z.object({
      messageId,
      repoIds: z.union([z.array(z.string()), z.literal('all')]),
    }),
  }),
  /** A repository question's Answer without code: the turn runs on Jira alone, as do the chat's next ones. */
  'assistant.answerWithoutCode': command({
    host: 'main',
    title: 'Answer without code',
    input: z.object({ messageId }),
  }),
  /**
   * A repository question's Skip: a missing repository's, as Answer without
   * code; a change not found (`notFound`), its turn doesn't run and the
   * chat's repositories stay as they were.
   */
  'assistant.skipRepoQuestion': command({
    host: 'main',
    title: 'Skip repository',
    input: z.object({ messageId }),
  }),
  /** A change not found (`notFound`)'s Retry: the question goes and its turn looks in the same repositories again. */
  'assistant.retryRepoQuestion': command({
    host: 'main',
    title: 'Look for the change again',
    input: z.object({ messageId }),
  }),
  /** Link a folder… in a repository question: adds a repository, then answers with it. */
  'assistant.linkRepoForQuestion': command({
    host: 'main',
    title: 'Link a folder…',
    input: z.object({ messageId }),
  }),
  /** An answered repository question's Change: asks it again; the answer applies from the next turn. */
  'assistant.changeRepoAnswer': command({
    host: 'main',
    title: 'Change repository',
    input: z.object({ messageId }),
  }),
  /**
   * "Which issue is this for?" (`targetQuestion`): `key`, one of the chat's
   * tags (or any key, tagged then), becomes its target; the paused turn runs.
   */
  'assistant.answerTargetQuestion': command({
    host: 'main',
    title: 'Use issue',
    input: z.object({ messageId, key: z.string() }),
  }),
  /** An answered target question's Change: asks it again; the pick applies from the next turn. */
  'assistant.changeTargetAnswer': command({
    host: 'main',
    title: 'Change issue',
    input: z.object({ messageId }),
  }),

  // Assistant v2 (window): where the conversation is shown.
  /**
   * The shown conversation (an issue's Assistant tab, the Assistant page's
   * panel): applies its newest waiting draft (Post as comment, Save to
   * field), edits it in place, or discards it; regenerates its newest
   * answer; stops its turn.
   */
  'assistant.applyReplyDraftSelected': command({
    // The shown conversation (an issue's Assistant tab, the Assistant page):
    // its newest waiting draft, its newest answer, its turn.
    keys: 'Mod+Shift+Enter',
    host: 'window',
    title: 'Apply reply draft',
    palette: {
      section: 'assistant',
      title: 'Post or save the reply draft',
      keywords: 'assistant ai comment field send',
    },
    input: noInput,
  }),
  'assistant.editReplyDraftSelected': command({
    keys: 'Mod+Shift+E',
    host: 'window',
    title: 'Edit reply draft',
    palette: {
      section: 'assistant',
      title: 'Edit the reply draft',
      keywords: 'assistant ai change',
    },
    input: noInput,
  }),
  'assistant.discardReplyDraftSelected': command({
    keys: 'Mod+Shift+Backspace',
    host: 'window',
    title: 'Discard reply draft',
    palette: {
      section: 'assistant',
      title: 'Discard the reply draft',
      keywords: 'assistant ai drop reject',
    },
    input: noInput,
  }),
  'assistant.regenerateSelected': command({
    keys: 'Mod+Alt+R',
    host: 'window',
    title: 'Regenerate',
    palette: {
      section: 'assistant',
      title: 'Regenerate the Assistant’s answer',
      keywords: 'assistant ai again retry',
    },
    input: noInput,
  }),
  'assistant.stopSelected': command({
    keys: 'Mod+.',
    host: 'window',
    title: 'Stop Assistant',
    palette: {
      section: 'assistant',
      title: 'Stop the Assistant',
      keywords: 'assistant ai cancel',
    },
    input: noInput,
  }),
  /**
   * Add as comment on the shown chat (⌘K): the answer named, else its
   * newest plain one, through `assistant.postAnswer`.
   */
  'assistant.addAsComment': command({
    host: 'window',
    title: 'Add as comment',
    palette: {
      section: 'assistant',
      title: 'Add the Assistant’s answer as a comment',
      keywords: 'assistant ai post jira reply',
    },
    input: z.object({ messageId: messageId.optional() }).optional(),
  }),
  /** Assistant page: deletes the selected conversation (`conversationDelete`). */
  'assistant.deleteChat': command({
    // Assistant › Skills: handled by the Skills page while it is open.
    // The Assistant page: the open conversation; its list of chats, beside
    // ⌘\ (sidebar) and ⌥⌘\ (right panel). Not ⌥⌘H: macOS's Hide Others.
    keys: 'Mod+Backspace',
    host: 'window',
    title: 'Delete chat',
    palette: {
      section: 'assistant',
      keywords: 'remove assistant conversation',
    },
    input: noInput,
  }),
  /** Assistant page: puts the cursor in the conversations' search. */
  'assistant.find': command({
    keys: 'Mod+Alt+F',
    host: 'window',
    title: 'Search chats',
    palette: {
      section: 'assistant',
      keywords: 'assistant find filter conversations',
    },
    input: noInput,
  }),
  /** Assistant page: shows or hides its list of chats (the history column). */
  'assistant.toggleHistory': command({
    keys: 'Mod+Shift+\\',
    host: 'window',
    title: 'Show/hide chat list',
    palette: {
      section: 'view',
      keywords: 'assistant history chats conversations list column hide show',
    },
    input: noInput,
  }),

  // The window's chat (docs/assistant.md › Where it shows): one panel
  // floating over the page above the status bar, whose tabs are its chats,
  // or the Assistant page; the page changing never closes it.
  /**
   * The window's Assistant chat, its one entry (⌘J; docs/assistant.md ›
   * Where it shows): one chat at two sizes, floating over the page or full
   * size on the Assistant page, opened where it is, never navigating back
   * first. `chat`: that conversation, its box focused. `subject`: a new
   * chat about it (an issue's or an epic's key, `project:PAY`, `rule:id`;
   * null: nothing in particular), its box keeping its words. `size`:
   * `page` full size, `float` back over the page it came from, `swap` the
   * other. None: the chat as it was, about what the page shows while
   * nothing is asked yet; folded away when focus is in it already. No
   * model yet: Settings › Model.
   */
  'assistant.open': command({
    // The window's floating chat: shown or folded into its tab. ⇧⌘J is Open
    // in AI app.
    keys: 'Mod+J',
    host: 'window',
    title: 'Open the Assistant',
    palette: {
      section: 'view',
      keywords: 'assistant ai chat ask floating panel page show set up model',
      entries: [
        { title: 'Show/hide the Assistant', params: undefined },
        { title: 'Open the chat as a page', params: { size: 'page' } },
        { title: 'Float the chat over the page', params: { size: 'float' } },
      ],
    },
    input: z
      .object({
        chat: z.string().optional(),
        subject: z.string().nullable().optional(),
        size: z.enum(['page', 'float', 'swap']).optional(),
      })
      .optional(),
  }),
  /** A new chat where the chat shows: the Assistant page's, else the floating one. */
  'assistant.new': command({
    keys: 'Mod+N',
    host: 'window',
    title: 'New chat',
    palette: {
      section: 'assistant',
      title: 'New Assistant chat',
      keywords: 'assistant ai chat conversation fresh general ask',
    },
    input: noInput,
  }),
  /** Folds the floating chat away (Esc in it, –); the status bar keeps its runs. */
  'assistant.minimize': command({
    host: 'window',
    title: 'Minimize Assistant',
    palette: {
      section: 'view',
      title: 'Minimize the Assistant',
      keywords: 'assistant ai chat minimize fold tab status bar',
    },
    input: noInput,
  }),
  /** Closes the floating chat (×); the chat stays in Chats. */
  'assistant.close': command({
    host: 'window',
    title: 'Close Assistant',
    palette: {
      section: 'view',
      title: 'Close the Assistant',
      keywords: 'assistant ai chat hide dismiss',
    },
    input: noInput,
  }),
  /** × on a new chat's context: the chat starts about nothing in particular. */
  'assistant.dropContext': command({
    host: 'window',
    title: 'Remove context',
    palette: {
      section: 'assistant',
      title: 'Remove the new chat’s context',
      keywords: 'assistant ai chat context issue clear remove x',
    },
    input: noInput,
  }),
  /**
   * The chats as a menu (Chats): All chats, the ones about what the side
   * panel shows, then Recent, searchable; the pick shows in the chat.
   */
  'assistant.history': command({
    host: 'window',
    title: 'Chat history…',
    palette: {
      section: 'assistant',
      title: 'Assistant chats…',
      keywords: 'assistant ai history conversations',
    },
    input: noInput,
  }),
  /**
   * Deletes the chat shown (⌘K; undoable). No shortcut: ⌘⌫ there would act
   * from anywhere on the page.
   */
  'assistant.deleteFloatChat': command({
    host: 'window',
    title: 'Delete chat',
    palette: {
      section: 'assistant',
      title: 'Delete the Assistant chat',
      keywords: 'remove assistant conversation',
    },
    input: noInput,
  }),
  /** The shown chat's skills as a menu; the pick runs in the chat. */
  'assistant.skills': command({
    host: 'window',
    title: 'Skills…',
    palette: {
      section: 'assistant',
      title: 'Run a skill in this chat…',
      keywords: 'assistant ai skill quick action prompt',
    },
    input: noInput,
  }),
  /**
   * Window: the issue quick actions' checklist in a dialog (preference
   * `quickActions`; docs/assistant.md › Quick actions): the composer's and
   * Ask the Assistant's "Edit quick actions…".
   */
  'quickActions.edit': command({
    host: 'window',
    title: 'Edit quick actions…',
    palette: {
      section: 'assistant',
      keywords: 'assistant skills quick actions order menu',
    },
    input: noInput,
  }),
  /**
   * The ask box's `/` menu: Skills, People and Issues, each its own
   * submenu; a person or an issue goes in at the caret. `atCaret` (`/`
   * typed) opens it there, else under the box's `/` button.
   */
  'assistant.addToQuestion': command({
    host: 'window',
    title: 'Add to question…',
    palette: {
      section: 'assistant',
      title: 'Add a skill, person or issue to my question…',
      keywords: 'assistant ai ask slash mention tag skill person issue',
    },
    input: z.object({ atCaret: z.boolean().optional() }).optional(),
  }),
  /**
   * Puts a question's words back in the shown chat's composer to change and
   * ask again (its Edit); without an id, the newest question.
   */
  'assistant.editQuestion': command({
    host: 'window',
    title: 'Edit question',
    palette: {
      section: 'assistant',
      title: 'Edit my last question to the Assistant',
      keywords: 'assistant ai ask again change rephrase',
    },
    input: z.object({ messageId: messageId.optional() }).optional(),
  }),
  /** The shown chat's subject, in an outside AI app (`agents.open`). */
  'assistant.openChatInAgent': command({
    host: 'window',
    title: 'Open this chat in another app',
    palette: {
      section: 'assistant',
      keywords: 'claude codex chatgpt ai agent deeplink',
      entries: AGENT_TARGETS.map((info) => ({
        title: `Open this chat in ${info.label}`,
        params: { target: info.target },
      })),
    },
    input: z.object({ target: agentTarget }),
  }),
  /**
   * ✦ Generate on an issue's field: asks the Assistant for the field's text (the
   * first skill whose target is that field, else a plain request), in
   * `conversationId` or a new chat tagging the issue, the issue its target;
   * the answer waits in the field as a suggestion. Main; returns where it runs.
   */
  'assistant.generateField': command({
    host: 'main',
    title: 'Generate field',
    input: z.object({
      issueKey: z.string(),
      field: fieldTarget,
      conversationId: z.string().optional(),
    }),
    output: ran,
  }),
};

export const ASSISTANT_QUERIES = {
  // Assistant (docs/assistant.md)
  /**
   * The Assistant's work on an issue's text fields: the suggestion waiting
   * in each tab, the Activity entries, each field's origin line
   * (docs/assistant.md › Field suggestions).
   */
  issueFieldAssistant: query({
    access: 'window',
    input: z.object({ key: z.string() }),
    output: typed<IssueFieldAssistant>(),
    reads: ['conversation_messages', 'conversations'],
    topic: () => topics.conversations(),
  }),
};
