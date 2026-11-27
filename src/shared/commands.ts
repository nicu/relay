// The command catalog: every action the app can perform, by name.
//
// Anything can run a command: a click, a shortcut, a menu item, the tray, an
// MCP tool, another command. Triggers only know the id; the handler lives in
// one feature module. See docs/commands.md.

import type { TriageKind } from './triage/suggest';
import type { SwitchWaiting } from './account-switch';
import {
  CALENDAR_BY,
  CALENDAR_LAYOUT_SHOWN,
  type CalendarBy,
} from './issue-calendar';
import type { PlaceHistory } from './place';
import type { FilterField } from './issue-filters';
import type { FetchPhase } from './stores';
import type {
  RepoChoice,
  RepoStatus,
  Repository,
  TurnOrigin,
} from './assistant';
import type { ModelDownload } from './builtin-models';
import type { FieldTarget } from './field-suggestions';
import { AGENT_TARGETS, type AgentTarget } from './agents';
import type {
  AgentHandoff,
  ConversationScope,
  WorkScope,
} from './conversations';
import type { SkillsImportPreview } from './skills';
import type { PlaybooksImportPreview } from './playbooks-file';
import type {
  ChangeSetOutcome,
  ChangeSetSource,
  ProposeResult,
} from './change-sets/model';
import type { RichFieldId } from './rich-fields';
import type {
  DraftPublishOutcome,
  IssueStatus,
  MoveAsks,
  MoveOutcome,
  MoveWorklog,
} from './data/models';
import type { MoveInput } from './move';
import type { DemoSeed } from './demo-seed';
import type { BatchMoveOutcome, BatchOutcome } from './batch';
import type { Action } from './actions';
import type { PluginOrigin } from './plugins/api';
import type { HandoverComment } from './handover';
import type { FieldEdit } from './data/mutations';
import type { Face, LinkSide } from './data/models';
import type { WeekDisplay } from './calendar';
import type { InboxDisplay, InboxEvent, SnoozeCondition } from './data/inbox';
import type { IssueDisplay } from './issue-display';
import type { Rule } from './rules/model';
import type { Issue } from './data/models';
import type { Place } from './place';
import type { Topic } from './data/topics';
import type { AccessLevel } from './access';
import type { McpClientKind } from './mcp';
import type { ActivityView } from './activity';
import type {
  BrowserTab,
  PageAct,
  PageSnapshot,
  PageTool,
  ShotArea,
  VideoOptions,
} from './browser';
import type {
  RecordingCapture,
  ScreenshotCapture,
  VideoCapture,
} from './captures';
import type { HarOptions, recordingSummary } from './har';
import type {
  RuleCheck,
  RuleDraftResult,
  RuleSpec,
  SaveImpact,
  StatusMatch,
} from './rules/check';
import type { RunResult } from './rules/run';
import type {
  ClearDataTarget,
  PreferenceKey,
  Preferences,
  SettingsSectionId,
} from './settings';
import { SETTINGS } from './settings';
import type { SetupStepId } from './setup';
import type { Toast } from './undo';
import type { ThemePreference } from './window-frame';
import type { Person } from './data/models';
import type { DecisionSource } from './decisions';
import type { TimerOrigin, TimerSource } from './timers';
import type { DayOver } from './timesheet';
import type { StatusRoute } from './status-routes';
import type { PlannedStep, PlaybookTrigger } from './playbooks';
import type { ViewState } from './view-state';

/**
 * Where a command's handler runs.
 * - `main`: once, in the main process (app-wide effects, Jira, windows).
 * - `window`: in one window's renderer (UI state of that window). When run
 *   from main (a menu item), it goes to the focused window.
 */
export type CommandHost = 'main' | 'window';

interface Spec<P = void, R = void> {
  params: P;
  result: R;
}

/**
 * A field menu's target: one issue, or (`keys`, several) the selection it
 * belongs to, whose menu then changes all of them (`PaletteSpec.many`).
 */
export interface SelectionField {
  key: string;
  keys?: string[];
}

// A main command that writes one issue returns a `BatchOutcome` too (its
// key in `changed`, or `unchanged`), as the batches do; a write the app
// can't make throws, recorded on the Errors page.

export interface CommandMap {
  // App
  'app.openMainWindow': Spec;
  'app.openSetupWindow': Spec;
  /**
   * Connected: the setup window stays on the steps that are needed, then
   * opens the app (docs/plans/setup.md).
   */
  'setup.afterConnect': Spec;
  /** Every setup step that applies, in the setup window. */
  'setup.run': Spec;
  /** Leaves a step, not offered again on its own. */
  'setup.skip': Spec<{ step: SetupStepId }>;
  /** A step done (its choice made by its own command): the next one shows. */
  'setup.complete': Spec<{ step: SetupStepId }>;
  /**
   * The emails the user commits with (preference `commitEmails`), matched
   * as well as each repository's `user.email` (docs/plans/activity.md).
   */
  'repos.setCommitEmails': Spec<{ emails: string[] }>;
  'app.openExternal': Spec<{ url: string }>;
  'app.copyText': Spec<{ text: string }>;
  'app.setTheme': Spec<{ theme: ThemePreference }>;
  /**
   * Reverts the last app action, or the text edit while a text field has
   * focus. `app: true` always means the app action (the toast, ⌘K).
   */
  'app.undo': Spec<{ app?: boolean } | undefined>;
  /** Re-applies the last undone app action; `app` as for `app.undo`. */
  'app.redo': Spec<{ app?: boolean } | undefined>;
  /** Shows a message in the window's toast (a window's write that failed). */
  /** `sticky`: stays until closed, a reason to read (`Toast.sticky`). */
  'app.toast': Spec<{
    message: string;
    action?: Toast['action'];
    sticky?: boolean;
  }>;
  /** Closes the toast shown (a sticky one's ×). */
  'app.dismissToast': Spec<undefined>;
  /** Opens a new issue in the public releases repository (shared/updates.ts). */
  'app.reportIssue': Spec;
  /**
   * Demo mode only (RELAY_DEMO, src/main/demo/seed-command.ts): stores what
   * a test needs that the demo never makes, as a sync or a tool would, and
   * announces it. Unhandled outside the demo.
   */
  'demo.seed': Spec<DemoSeed>;

  // Updates (features/updates.ts, docs/updates.md)
  /** Asks the releases repository for its latest release now. */
  'updates.check': Spec;
  /**
   * Gets the update found: downloads the zip to Downloads (macOS), lets
   * Squirrel download it (Windows), or opens its release page (Linux).
   */
  'updates.download': Spec;
  /** The update downloaded: shows the zip in Finder, or restarts into it (Windows). */
  'updates.install': Spec;
  /** Opens the release page of the version running. */
  'updates.openReleaseNotes': Spec;
  /**
   * A window saw the connection come back (its `online` event; main has no
   * event of its own): refresh what went stale, send waiting changes.
   */
  'app.wentOnline': Spec;

  // Jira connection
  /** Signs in through the browser (OAuth): opens Atlassian's consent page. */
  'jira.signIn': Spec;
  /** Opens the consent page of the sign-in in progress again. */
  'jira.reopenBrowser': Spec;
  /** Stops waiting for the browser. */
  'jira.cancelSignIn': Spec;
  'jira.createToken': Spec;
  'jira.enterToken': Spec;
  'jira.connectWithToken': Spec<{
    site: string;
    email: string;
    apiToken: string;
  }>;
  'jira.backToStart': Spec;
  /**
   * Signs in again the way the account did (the browser, or its token), in
   * the setup window; the app keeps working meanwhile.
   */
  'jira.reconnect': Spec;
  'jira.disconnect': Spec;

  // Accounts (docs/plans/multi-account.md): several Jira accounts signed
  // in, the app showing one, switched in place.
  /**
   * Shows `account` (its key, `ownerKey`) in the app's window. With changes
   * not in Jira yet and no `waiting`, it doesn't switch: it asks (`asks`,
   * and the `accounts.switching` store the window's dialog shows). `queue`
   * switches now, the changes sent the next time this account is shown;
   * `send` sends them, then switches (shared/account-switch.ts). `n`
   * instead of `account`: the switcher's first to ninth signed-in account
   * (Switch to account 1…9, each bindable: `ACCOUNT_SLOTS`); the one shown
   * or none there does nothing.
   */
  'accounts.switchTo': Spec<
    | { account: string; n?: undefined; waiting?: SwitchWaiting }
    | { n: number; account?: undefined; waiting?: SwitchWaiting },
    { asks: { waiting: number } } | undefined
  >;
  /** Leaves the shown account as it is: the switch asked about doesn't happen. */
  'accounts.cancelSwitch': Spec;
  /**
   * Sends what waits for Jira now, backed-off changes too; refused and
   * conflicting ones stay as they are (Wait Until Sent).
   */
  'outbox.sendNow': Spec;
  /** Signs in to another Jira account, in the setup window; Cancel goes back. */
  'accounts.add': Spec;
  /**
   * Closes the shown account and deletes its folder and registry entry (its
   * credentials are already gone: Remove all data), then shows another.
   */
  'accounts.removeShown': Spec;

  // Issues
  /** The issue's Jira page, or with `commentId` that comment on it. */
  'issues.openInBrowser': Spec<{ key: string; commentId?: string }>;
  /**
   * Shows an issue's page in the window's tab (its own tab with `tab`, as
   * ⌘-click and middle-click do). `reveal`: showing what an undo brought
   * back, so a tab it opens is no undo step of its own.
   */
  'issues.open': Spec<{
    key: string;
    tab?: boolean;
    reveal?: boolean;
  }>;
  /**
   * Shows an issue in a list's right panel without opening a tab: its Inbox
   * item, else My work's panel; else its page.
   */
  'issues.peek': Spec<{ key: string }>;
  'issues.copyKey': Spec<{ key: string }>;
  /** Copies the issue's Jira link, or with `commentId` the comment's. */
  'issues.copyLink': Spec<{ key: string; commentId?: string }>;
  /**
   * Reads every list and the projects from Jira again (Refresh all). The
   * refreshes share one shape: by hand they read now; `ifStale` (not asked
   * by hand) only what is older than Sync every.
   */
  'sync.refreshAll': Spec<{ ifStale?: boolean } | undefined>;
  /**
   * ⌘R: reads again from Jira everything the window shows now (the page's
   * list, the epic, the open issue, its comments, the inbox, worklogs).
   */
  'view.refresh': Spec;
  /**
   * Reads one issue again from Jira now: details, comments, links,
   * development. False when Jira didn't return it. `ifStale`: not asked by
   * hand, so the last try (found, not found or failed) holds for Sync every.
   */
  'issues.refresh': Spec<{ key: string; ifStale?: boolean }, boolean>;

  // Assistant (docs/assistant.md): the model.
  /** Reaches the model endpoint; lists its models when it can, and says whether a key is stored. */
  'assistant.testConnection': Spec<
    undefined,
    { ok: boolean; models?: string[]; error?: string; hasKey: boolean }
  >;
  /** Stores (or with null, clears) the endpoint's API key in the keychain. */
  'assistant.setApiKey': Spec<{ key: string | null }>;
  /**
   * Has the model server load the model now (a one-token request), so the
   * next question doesn't wait for it; at most every few minutes, never
   * while a turn runs. A chat coming into view runs it.
   */
  'assistant.warmUp': Spec;
  /**
   * Downloads a Built-in model (`id`, else the one chosen in Settings ›
   * Model), resuming a paused one; progress in store `assistant.models`.
   * Resolves with where it ended: ready, paused, failed, or (demo mode)
   * absent and recorded.
   */
  'assistant.downloadModel': Spec<{ id?: string } | undefined, ModelDownload>;
  /** Pauses a Built-in model's download; its partial file stays to resume. */
  'assistant.pauseModelDownload': Spec<{ id?: string } | undefined>;
  /** Removes a Built-in model's file (or partial file) from this computer. */
  'assistant.removeModel': Spec<{ id?: string } | undefined>;

  // Calendar feed (docs/settings.md › Days off): out-of-office days.
  /** Stores (or with null, clears) the feed's URL in the keychain, then reads it. */
  'calendar.setFeedUrl': Spec<{ url: string | null }>;
  /** Reads the calendar feed again now. */
  'calendar.refreshFeed': Spec;

  // Assistant v2: repositories (main; preference `repositories`).
  /**
   * Adds a repository: asks for its folder in the native dialog (never a
   * path from the caller), named after the folder; returns its id, or null
   * when the dialog was cancelled.
   */
  'assistant.addRepository': Spec<undefined, { id: string } | null>;
  /** Renames a repository (its name prefixes its paths in code tools). */
  'assistant.updateRepository': Spec<{
    id: string;
    change: Partial<Omit<Repository, 'id' | 'path'>>;
  }>;
  /** Asks for another folder for a repository (Change…). */
  'assistant.pickRepositoryFolder': Spec<{ id: string }>;
  'assistant.removeRepository': Spec<{ id: string }>;
  /** Each repository's folder state now, by id. */
  'assistant.repositoryStatus': Spec<undefined, Record<string, RepoStatus>>;

  // Assistant v2: skills. Data changes are mutations (`skill*`); these
  // are the files (main) and the Skills page's actions (window).
  /** Saves skills to a JSON file the user picks (all when `ids` is absent). */
  'skills.export': Spec<{ ids?: string[] } | undefined>;
  /** Asks for a skills file and returns its skills, each marked against the current list. */
  'skills.readImport': Spec<void, SkillsImportPreview | null>;
  /** Window (Skills page): puts the defaults back as shipped (`skillRestoreDefaults`). */
  'skills.restoreDefaults': Spec;
  /** Window (Skills page): removes every default (`skillStartClean`), after a confirm. */
  'skills.startClean': Spec;

  // Assistant v2: conversations (main). Progress is store `assistant.turns`;
  // conversations and messages are the `conversation*` queries.
  /**
   * Starts a chat: about what it tags (`tags`, and the keys `text` names),
   * with a scope that is no issue (a rule, a project, My work). With
   * `skillId` or `text` its first turn starts too.
   */
  'assistant.startChat': Spec<
    {
      tags?: string[];
      scope?: ConversationScope;
      title?: string;
      repos?: RepoChoice;
      skillId?: string;
      text?: string;
      origin?: TurnOrigin;
    },
    { conversationId: string; turnId?: string }
  >;
  /** Asks a follow-up in plain words; queues a turn. */
  'assistant.send': Spec<
    { conversationId: string; text: string },
    { turnId: string }
  >;
  /**
   * Runs a skill: in `conversationId`, else in a new chat with `scope`
   * (issues and an epic become its tags). `issueKey`: the issue it runs on,
   * tagged in the request and made the chat's target; without one, the
   * chat's target (its only tag, or the one picked), else it asks which
   * (`targetQuestion`). Rules run it headless with their `origin`. Returns
   * where it runs.
   */
  'assistant.runSkill': Spec<
    {
      skillId: string;
      conversationId?: string;
      issueKey?: string;
      /**
       * The text it runs on (a selection in the issue), quoted in its
       * request; a change-set skill reads it.
       */
      text?: string;
      scope?: WorkScope | ConversationScope;
      repos?: RepoChoice;
      origin?: TurnOrigin;
    },
    { conversationId: string; turnId: string }
  >;
  /** Stops the conversation's queued or running turn. */
  'assistant.stop': Spec<{ conversationId: string }>;
  /** Asks again for an answer (its turn's request), as a new answer. */
  'assistant.regenerate': Spec<{ messageId: string }, { turnId: string }>;
  /**
   * Applies an answer's draft to its target: posts it as a comment, or saves
   * it to the description or the field (outbox), with the user's edit
   * `text` if given; marks it posted or saved. From a window it's one undo
   * step: undo takes the write back and the draft returns.
   */
  'assistant.applyReplyDraft': Spec<{ messageId: string; text?: string }>;
  /**
   * An answer's own action (reference/assistant §1.4): posts a plain answer
   * as a comment on its chat's issue (`issueCommentAdd`, through the outbox;
   * undoable from a window). Needs no window.
   */
  'assistant.postAnswer': Spec<{ messageId: string }>;
  /**
   * A repository question (docs/assistant.md › Repositories): read these
   * repositories (or `all`, those linked later too) in this conversation;
   * the pick is ticked the next time a chat on the project asks
   * (preference `projectRepos`). Its paused turn runs.
   */
  'assistant.answerRepoQuestion': Spec<{
    messageId: string;
    repoIds: string[] | 'all';
  }>;
  /** A repository question's Answer without code: the turn runs on Jira alone, as do the chat's next ones. */
  'assistant.answerWithoutCode': Spec<{ messageId: string }>;
  /**
   * A repository question's Skip: a missing repository's, as Answer without
   * code; a change not found (`notFound`), its turn doesn't run and the
   * chat's repositories stay as they were.
   */
  'assistant.skipRepoQuestion': Spec<{ messageId: string }>;
  /** A change not found (`notFound`)'s Retry: the question goes and its turn looks in the same repositories again. */
  'assistant.retryRepoQuestion': Spec<{ messageId: string }>;
  /** Link a folder… in a repository question: adds a repository, then answers with it. */
  'assistant.linkRepoForQuestion': Spec<{ messageId: string }>;
  /** An answered repository question's Change: asks it again; the answer applies from the next turn. */
  'assistant.changeRepoAnswer': Spec<{ messageId: string }>;
  /**
   * "Which issue is this for?" (`targetQuestion`): `key`, one of the chat's
   * tags (or any key, tagged then), becomes its target; the paused turn runs.
   */
  'assistant.answerTargetQuestion': Spec<{ messageId: string; key: string }>;
  /** An answered target question's Change: asks it again; the pick applies from the next turn. */
  'assistant.changeTargetAnswer': Spec<{ messageId: string }>;

  // Assistant v2 (window): where the conversation is shown.
  /**
   * Runs a skill on the issue in a new chat tagging it, and shows that
   * chat. `text`: what it runs on (else the page's selected text, for a
   * skill that reads it).
   */
  'issues.runSkill': Spec<{ key: string; skillId: string; text?: string }>;
  /** The issue's skills as a menu (and a chat about it); the pick runs. */
  'issues.askAssistant': Spec<{ key: string }>;
  // Open in… (docs/open-in-apps.md)
  /**
   * Starts a conversation in an outside AI app with a chat's subject (an
   * issue, a scope, or nothing), a skill or the user's words, in the
   * subject's repository. `needsRepo`: several repositories fit, pick one.
   */
  'agents.open': Spec<
    {
      target: AgentTarget;
      /** What it's about: the chat's tags (an issue's key from its menu). */
      tags?: string[];
      scope?: ConversationScope;
      skillId?: string;
      text?: string;
      repoId?: string;
      /** The chat it goes from; none: a new one, noted with its tags. */
      conversationId?: string;
    },
    | { status: 'opened' | 'copied'; conversationId?: string }
    | { status: 'needsRepo'; repos: { id: string; name: string }[] }
  >;
  /**
   * Notes a handoff in the subject's chat (a `system` message), making the
   * chat when it has none; its id. Not behind `needsAssistant`.
   */
  'agents.logHandoff': Spec<
    { conversationId?: string; title?: string; handoff: AgentHandoff },
    string
  >;
  /**
   * The issue in the default outside app (preference `agentDefault`), or in
   * `target`; with a skill's ask when `skillId` is given.
   */
  'issues.openInAgent': Spec<{
    key: string;
    target?: AgentTarget;
    skillId?: string;
  }>;
  /**
   * The shown conversation (an issue's Assistant tab, the Assistant page's
   * panel): applies its newest waiting draft (Post as comment, Save to
   * field), edits it in place, or discards it; regenerates its newest
   * answer; stops its turn.
   */
  'assistant.applyReplyDraftSelected': Spec;
  'assistant.editReplyDraftSelected': Spec;
  'assistant.discardReplyDraftSelected': Spec;
  'assistant.regenerateSelected': Spec;
  'assistant.stopSelected': Spec;
  /**
   * Add as comment on the shown chat (⌘K): the answer named, else its
   * newest plain one, through `assistant.postAnswer`.
   */
  'assistant.addAsComment': Spec<{ messageId?: string } | undefined>;
  /** Assistant page: deletes the selected conversation (`conversationDelete`). */
  'assistant.deleteChat': Spec;
  /** Assistant page: puts the cursor in the conversations' search. */
  'assistant.find': Spec;
  /** Assistant page: shows or hides its list of chats (the history column). */
  'assistant.toggleHistory': Spec;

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
  'assistant.open': Spec<
    | {
        chat?: string;
        subject?: string | null;
        size?: 'page' | 'float' | 'swap';
      }
    | undefined
  >;
  /** A new chat where the chat shows: the Assistant page's, else the floating one. */
  'assistant.new': Spec;
  /** Folds the floating chat away (Esc in it, –); the status bar keeps its runs. */
  'assistant.minimize': Spec;
  /** Closes the floating chat (×); the chat stays in Chats. */
  'assistant.close': Spec;
  /** × on a new chat's context: the chat starts about nothing in particular. */
  'assistant.dropContext': Spec;
  /**
   * The chats as a menu (Chats): All chats, the ones about what the side
   * panel shows, then Recent, searchable; the pick shows in the chat.
   */
  'assistant.history': Spec;
  /**
   * Deletes the chat shown (⌘K; undoable). No shortcut: ⌘⌫ there would act
   * from anywhere on the page.
   */
  'assistant.deleteFloatChat': Spec;
  /** The shown chat's skills as a menu; the pick runs in the chat. */
  'assistant.skills': Spec;
  /**
   * Window: the issue quick actions' checklist in a dialog (preference
   * `quickActions`; docs/assistant.md › Quick actions): the composer's and
   * Ask the Assistant's "Edit quick actions…".
   */
  'quickActions.edit': Spec;
  /**
   * The ask box's `/` menu: Skills, People and Issues, each its own
   * submenu; a person or an issue goes in at the caret. `atCaret` (`/`
   * typed) opens it there, else under the box's `/` button.
   */
  'assistant.addToQuestion': Spec<{ atCaret?: boolean } | undefined>;
  /**
   * Puts a question's words back in the shown chat's composer to change and
   * ask again (its Edit); without an id, the newest question.
   */
  'assistant.editQuestion': Spec<{ messageId?: string } | undefined>;
  /** The shown chat's subject, in an outside AI app (`agents.open`). */
  'assistant.openChatInAgent': Spec<{ target: AgentTarget }>;
  /**
   * ✦ Generate on an issue's field: asks the Assistant for the field's text (the
   * first skill whose target is that field, else a plain request), in
   * `conversationId` or a new chat tagging the issue, the issue its target;
   * the answer waits in the field as a suggestion. Main; returns where it runs.
   */
  'assistant.generateField': Spec<
    { issueKey: string; field: FieldTarget; conversationId?: string },
    { conversationId: string; turnId: string }
  >;
  /** ✦ Generate for the issue's field (`field`, else the description), then shows the chat it runs in. */
  'issues.generateField': Spec<{ key: string; field?: FieldTarget }>;
  /**
   * A field suggestion (`field`, else the newest waiting): Accept writes
   * it to Jira (`assistant.applyReplyDraft`), Edit first opens it in the field's
   * inline editor, Discard drops it (`messageDraftState`, undoable), Show
   * unfolds its field and scrolls to it (the chat card's Show in issue).
   */
  'issues.acceptSuggestion': Spec<{ key: string; field?: FieldTarget }>;
  'issues.editSuggestion': Spec<{ key: string; field?: FieldTarget }>;
  'issues.discardSuggestion': Spec<{ key: string; field?: FieldTarget }>;
  'issues.showSuggestion': Spec<{ key: string; field?: FieldTarget }>;
  /**
   * Puts the cursor in the issue's comment box, where the issue is shown;
   * with `text` (Markdown), drafts it there first, to edit and send.
   */
  'issues.comment': Spec<{ key: string; text?: string }>;
  /** The statuses the issue can move to, as a menu; the pick goes to Jira. */
  'issues.changeStatus': Spec<SelectionField>;
  /**
   * Moves the issue to a status through a dialog asking what the move's
   * screen wants (its required fields, a worklog); `logWork` asks for time
   * even when the screen doesn't (Jira turned the move down without it).
   */
  'issues.moveWithFields': Spec<{
    key: string;
    statusId: string;
    logWork?: boolean;
    /** Jira's words for turning the move down, shown above the form. */
    refusal?: string;
    /** What the move asks for, as just read (`issues.moveAsks`); else read now. */
    prepared?: { to: IssueStatus; asks: MoveAsks };
    /** The rule's ask this move approves. */
    approves?: string;
  }>;
  /**
   * Moves the issue on the board shown into a column (`status:in-review`),
   * or the next or previous one (`step`, ⇧→ ⇧←): to the one status of that
   * column Jira's workflow leads to from where it is, a menu of them when
   * there are several, a toast when none. `at`: where a menu opens (the drop).
   */
  'issues.moveToColumn': Spec<{
    key: string;
    /** Several cards dragged together (a selection): all of them move. */
    keys?: string[];
    /** The column by id; else `step`. */
    column?: string;
    /** The board's next column (1) or previous (-1) from the card's. */
    step?: 1 | -1;
    at?: { x: number; y: number };
  }>;
  /** Who the issue can go to, as a menu (Assign to Me, Unassign). */
  'issues.changeAssignee': Spec<SelectionField>;
  /**
   * People to mention whose name contains `query`: those the app holds,
   * then Jira's user search when online (at most `limit`, default 8).
   */
  'people.search': Spec<{ query: string; limit?: number }, Person[]>;
  /**
   * What the New issue form offers: the projects the app knows (the most
   * used first), and for `projectKey` (default: the first) its issue types
   * and epics. Online, the types come from Jira and are kept for offline.
   */
  /** The next draft issue's key (`D-<n>`), its number taken for good. */
  'issues.newDraftKey': Spec<undefined, string>;
  'issues.createOptions': Spec<
    { projectKey?: string } | undefined,
    {
      projects: string[];
      projectKey: string | null;
      types: { id: string; name: string }[];
      epics: { key: string; summary: string }[];
    }
  >;
  /**
   * The sprints an issue can move to: its project's open sprints (active
   * first), from Jira when reachable, else as last looked up.
   */
  /**
   * Where an issue can move from its status, for the status menu: Jira's
   * transitions for it, as read (fresh) or read now. `waiting`: a status
   * change of it isn't in Jira yet, so where it leads isn't known; `offline`
   * / `failed`: never read and Jira can't be asked now.
   */
  'issues.transitions': Spec<
    { key: string },
    {
      state: 'ready' | 'waiting' | 'offline' | 'failed';
      /**
       * The statuses it can move to and the one it's in, in the project's
       * workflow order; empty unless `ready`.
       */
      moves: IssueStatus[];
    }
  >;
  /**
   * What moving the issue to a status asks for, read from Jira just before
   * the move: its screen's required fields the issue has no value for, and
   * its worklog (`asks` null: nothing). `unknown`: Jira can't be asked
   * (offline, not in Jira yet), so the move goes as it is; `gone`: Jira no
   * longer offers that move.
   */
  /**
   * Moves an issue to a status, or says why it can't yet: what any caller
   * runs. `asks`: nothing changed, the move wants what `missing` names, so
   * run it again with `fields` and `worklog`. `logFirst`: time logged before
   * the move, when its screen takes none. `checked`: the caller has just read
   * what it wants, so Jira isn't asked again.
   */
  // Playbooks (docs/plans/playbooks.md › Playbooks).
  /**
   * What running a playbook on an issue would do: its steps (nested ones
   * flattened in), each to run or skipped with why, and for each move its
   * status found by name, else the statuses to pick from.
   */
  'playbooks.plan': Spec<
    { id: string; key: string },
    {
      key: string;
      projectKey: string;
      steps: PlannedStep[];
      moves: Record<string, { statusId?: string; choices: IssueStatus[] }>;
    }
  >;
  /**
   * Runs a playbook on issues, each step as the app's own command: `skip`
   * the optional steps unticked, `statuses` a move step's picked status by
   * step id (`remember`: kept for the issue's project).
   */
  'playbooks.run': Spec<
    {
      id: string;
      keys: string[];
      skip?: string[];
      statuses?: Record<string, string>;
      remember?: boolean;
    },
    {
      runs: {
        key: string;
        steps: {
          id: string;
          label: string;
          state: 'done' | 'skipped' | 'failed';
          reason?: string;
        }[];
      }[];
    }
  >;
  /** Opens a playbook's run dialog on the issue asked for, else the one shown. */
  'playbooks.open': Spec<{ id: string; key?: string }>;
  /** Reads the linked repositories' branches now: new and merged ones offer their playbook. */
  'git.rescan': Spec;
  // The Playbooks page (window): like the Skills page.
  'nav.playbooks': Spec;
  /** Main: saves these playbooks (all when no ids) to a file the user picks. */
  'playbooks.export': Spec<{ ids?: string[] } | undefined>;
  /** Main: asks for a playbooks file and returns its playbooks, each marked against the current list. */
  'playbooks.readImport': Spec<void, PlaybooksImportPreview | null>;
  /**
   * Main: the playbook a trigger offers (docs/plans/playbooks.md ›
   * Triggers): a new branch or a merge, `id` null for none. One playbook
   * per trigger; it replaces the one before.
   */
  'playbooks.setTrigger': Spec<{ trigger: PlaybookTrigger; id: string | null }>;
  /** Window: the open playbook offered on a new branch, or not. */
  'playbooks.toggleBranchTrigger': Spec;
  /** Window: the open playbook offered on a merge, or not. */
  'playbooks.toggleMergeTrigger': Spec;
  /** Copies a new branch's name for the issue, by Settings › Repositories' pattern. */
  'issues.copyBranchName': Spec<{ key: string }, { name: string }>;
  /** A menu of the playbooks, to run one on the issue asked for or shown. */
  'playbooks.pick': Spec<{ key: string } | undefined>;
  /**
   * The statuses a route reaches from where the issue is (docs/plans/
   * playbooks.md › Status routes), beyond its direct moves: each with the
   * statuses it passes through, the shortest first.
   */
  'issues.routes': Spec<{ key: string }, { routes: StatusRoute[] }>;
  /**
   * Moves an issue to a status: one move, asking what the move's screen
   * wants (`asks`: nothing happened); or, to a status several moves away
   * with nothing to answer, along its route (`via`), queued as one change
   * walked in Jira from wherever the issue is then. No route seen: one move.
   */
  /**
   * Runs one action (shared/actions: a move, a comment, a field, a timer, a
   * skill, a playbook…) through the one executor, as the user's own change:
   * read against the issue first, a value it doesn't allow refused naming
   * those it allows. A move goes as `issues.move` does (`asks`: its dialog's).
   */
  'actions.run': Spec<{ action: Action }, MoveOutcome | { state: 'done' }>;
  'issues.move': Spec<
    MoveInput & {
      key: string;
      statusId: string;
      logFirst?: MoveWorklog;
      /**
       * Answers by the screen's field name or id (an MCP client's, a
       * plugin's), resolved against what Jira asks; `fields` wins.
       */
      named?: Record<string, string | string[]>;
      checked?: boolean;
      /** The rule's ask this move approves: resolved with it, back with its undo. */
      approves?: string;
    },
    MoveOutcome
  >;
  /**
   * Does what a rule's Jira action waiting in the review asked
   * (`transition`, `comment`, `set_field`, `add_to_release`), and resolves
   * it. `asks`: the move wants more; nothing happened.
   */
  'rules.approveAsk': Spec<{ id: string }, MoveOutcome | { state: 'done' }>;
  /** Dismisses a rule's Jira action waiting in the review: nothing is written. */
  'rules.dismissAsk': Spec<{ id: string }>;

  // Change sets (docs/plans/change-sets.md): proposed, reviewed, applied.
  /**
   * Proposes operations for review: normalized, checked against what the
   * source may touch (`scope`: `source`, the issue it ran on and those its
   * text names; `known`, any stored issue), kept as a change set waiting
   * for review (its dialog, the title bar's `N to review`; never Inbox).
   * Writes nothing else. Returns its id (none when no
   * operation survived) and what was turned down, with why.
   */
  'changes.propose': Spec<
    {
      source: ChangeSetSource;
      ops: unknown;
      sourceText?: string;
      scope?: 'source' | 'known';
    },
    ProposeResult
  >;
  /**
   * Applies a change set's operations (`opIds`, default all), each edited
   * as `edits` says (by op id: the text the review shows), each as the
   * user's own write (outbox, drafts): from a window, one undo step that
   * also puts the set back waiting, its review open again. Returns how
   * each went.
   */
  'changes.apply': Spec<
    { id: string; opIds?: string[]; edits?: Record<string, string> },
    ChangeSetOutcome
  >;
  /** Dismisses a change set: nothing of it is written (undoable from a window). */
  'changes.dismiss': Spec<{ id: string }>;
  /**
   * Opens the review dialog on what waits for review: a change set, an
   * MCP client's or plugin's write asking for approval, or a rule's Jira
   * action that asks first, by `id` (it closes once decided), else on the
   * oldest of all, stepping to the next after each decision. Deciding is
   * `changes.apply` / `changes.dismiss` for a set, `mcpRequestApprove` /
   * `mcpRequestDeny` for a request, `rules.approveAsk` / `rules.dismissAsk`
   * for a rule's.
   */
  'changes.review': Spec<{ id?: string } | undefined>;
  'issues.moveAsks': Spec<
    { key: string; statusId: string },
    {
      state: 'ready' | 'unknown' | 'gone';
      /** The status it leads to, when `ready`. */
      to: IssueStatus | null;
      asks: MoveAsks | null;
    }
  >;
  /** The site's priorities: kept, else read from Jira now. */
  'issues.priorities': Spec<undefined, { id: string; name: string }[]>;
  'issues.sprintChoices': Spec<
    { key: string },
    { sprints: { id: number; name: string; active: boolean }[] }
  >;
  /** Opens the sprint menu of an issue (its sprints, and the backlog). */
  'issues.changeSprint': Spec<SelectionField>;
  /**
   * The versions an issue's fix versions can be: its project's unreleased
   * versions in Jira's order, from Jira when reachable, else as last looked
   * up, then those its project's stored issues have (`unreleased` false:
   * not known to be).
   */
  'issues.versionChoices': Spec<
    { key: string },
    { versions: { id: string; name: string; unreleased: boolean }[] }
  >;
  /** Opens the fix versions menu of an issue (a checklist). */
  'issues.changeFixVersions': Spec<SelectionField>;
  /** Opens the people picker for an issue's reporter. */
  'issues.changeReporter': Spec<SelectionField>;
  /** Opens an issue's story points menu (the usual sizes, or one typed). */
  'issues.changePoints': Spec<SelectionField>;
  /** Opens an issue's labels menu (its labels to take off, one typed to add). */
  'issues.changeLabels': Spec<SelectionField>;
  /**
   * Opens an issue's due date menu (near days, or one typed); with `day`,
   * sets it to that day (null: none) without asking (a calendar's drop).
   */
  'issues.changeDueDate': Spec<SelectionField & { day?: string | null }>;
  /**
   * The issue's due date a day earlier or later (an issue calendar's ⌥←
   * ⌥→), an undo step; back with the new day. Refused without a due date.
   */
  'issues.dueDateEarlier': Spec<{ key: string }, string>;
  'issues.dueDateLater': Spec<{ key: string }, string>;
  /**
   * Opens an issue's start date menu, where the site has the field; with
   * `day`, sets it to that day (null: none) without asking (a calendar's drop).
   */
  'issues.changeStartDate': Spec<SelectionField & { day?: string | null }>;
  /**
   * Opens the menu of an issue's fields its labels leave out (reporter,
   * type, sprint, fix versions, points, labels, dates), each with its value.
   */
  'issues.showFields': Spec<{ key: string }>;
  /**
   * Opens the New issue form; `projectKey` and `epicKey` preset it, `type`
   * its type (`epic`: the project's epic type, New epic).
   */
  'issues.create': Spec<
    { projectKey?: string; epicKey?: string; type?: 'epic' } | undefined
  >;
  /** An issue created in the app got its Jira key: its tabs follow it. */
  'tabs.renameIssue': Spec<{ from: string; to: string }>;
  /** Issues gone (a draft discarded): their tabs close, not as an undo step. */
  'tabs.forget': Spec<{ keys: string[] }>;
  /**
   * Puts the composer of the issue shown on a reply: its cursor there, the
   * comment's author mentioned. Without an id, the comment Inbox opened at,
   * else the last one by someone else.
   */
  'comments.reply': Spec<{ key: string; id?: string }>;
  /** Picks files for the comment being written on the issue, into its text. */
  'comments.attachFile': Spec<{ key: string }>;
  /** Opens one of the user's comments for editing, where it is shown. */
  'comments.edit': Spec<{ key: string; id: string }>;
  /** Deletes a comment (undoable). */
  'comments.delete': Spec<{ key: string; id: string }, BatchOutcome>;
  /** Puts the cursor in the issue's title, where the issue is shown. */
  'issues.rename': Spec<{ key: string }>;
  /** Opens the issue's description for editing, where the issue is shown. */
  'issues.editDescription': Spec<{ key: string }>;
  /** Opens one of the issue's rich-text fields for editing in place, where the issue is shown. */
  'issues.editField': Spec<{ key: string; field: RichFieldId }>;
  /** The site's priorities, as a menu; the pick goes to Jira. */
  'issues.changePriority': Spec<SelectionField>;
  /** The project's known epics (and No epic), as a menu; the pick goes to Jira. */
  'issues.changeEpic': Spec<SelectionField>;
  /**
   * Links an issue to another: a menu of relations (Blocked by, Blocks,
   * Relates to…), each opening the issues to pick; the link goes to Jira.
   */
  'issues.addRelation': Spec<{ key: string }>;
  /** The issues to pick one this issue is blocked by (a Blocks link). */
  'issues.addBlocker': Spec<{ key: string }>;
  /**
   * Attaches files to an issue, picked from disk (drafts' wait for Publish).
   * Without a key: the issue the window shows.
   */
  'issues.attachFile': Spec<{ key: string } | undefined>;
  /** Removes a file from an issue, in Jira too; undoable while Jira has it. */
  'issues.deleteAttachment': Spec<{ key: string; id: string }, BatchOutcome>;
  /** Removes an issue link (`id` as Related lists it), in Jira too; undoable. */
  'issues.removeRelation': Spec<
    { key: string; otherKey: string; id: string },
    BatchOutcome
  >;
  // Backlinks (docs/plans/notion-obsidian.md § 1): an issue whose text
  // names `key` and has no link to it (its rail's Connections).
  /**
   * Links `otherKey`, an issue that mentions `key`, to it: `type` and the
   * side `key` is on as `issueRelationAdd` takes them, else Relates to
   * (`defaultMentionLink`). Through the outbox; undoable from a window.
   */
  'issues.linkMention': Spec<
    {
      key: string;
      otherKey: string;
      type?: string;
      side?: LinkSide;
    },
    BatchOutcome
  >;
  /** The issues that mention `key` with no link to it, as a menu: a pick links it (Relates to). */
  'issues.linkMentions': Spec<{ key: string }>;
  /**
   * Log time on an issue: a dialog for how long, when, and a comment.
   * Without a key: the issue the window shows (its page, or a panel's).
   */
  'worklogs.log': Spec<{ key: string } | undefined>;
  /** The same dialog over one of the user's worklogs, by id. */
  'worklogs.edit': Spec<{ id: string }>;
  /** Deletes worklogs (the Timesheet's selection, ⌫). */
  'worklogs.delete': Spec<{ ids: string[] }>;
  /**
   * Moves a worklog or a draft to a new start, on any day, its length kept
   * (a drag on the Timesheet). Undoable; a worklog's goes through the outbox.
   */
  'worklogs.move': Spec<{ id: string; startedAt: number }>;
  /** Changes how long a worklog or a draft runs (its bottom edge dragged). Undoable. */
  'worklogs.resize': Spec<{ id: string; seconds: number }>;
  /**
   * Makes timesheet drafts from the activity signals (docs/plans/activity.md
   * › Timesheet generation) for a month (any day of it, or `last`; default
   * this month), shown on the Timesheet's month; or for the days from `from`
   * up to `to` (YYYY-MM-DD, `to` not included: the Timesheet's day or week),
   * leaving the Timesheet on them.
   */
  /**
   * Create drafts: the gaps of the working days filled from activity,
   * around timers' entries (docs/plans/playbooks.md › Timers).
   */
  'timesheet.generate': Spec<
    { month?: string } | { from: string; to: string } | undefined
  >;
  /** The selected draft's signals, in a popover from its card. */
  'timesheet.draftSignals': Spec;
  /** The Timesheet's Drafts menu: generate, accept or discard what it shows. */
  'timesheet.draftsMenu': Spec;
  /**
   * Auto-fit Drafts on or off (preference `autoFitDrafts`): a draft moved or
   * resized, its day's other unchanged drafts fill what's left of it.
   */
  'timesheet.toggleAutoFit': Spec;
  /**
   * Opens a draft (or a timer's entry) in the Log time dialog, by id: its
   * issue, time and start, to accept as changed.
   */
  'timesheet.editDraft': Spec<{ id: string }>;
  /** The Timesheet's selected drafts, accepted (⌥A): `timesheet.acceptDrafts`. */
  'timesheet.acceptDraftsSelected': Spec;
  /**
   * Accepts drafts and timers' entries (docs/plans/playbooks.md › Timers),
   * in two steps: rounds them (a timer up to the worklog step) and checks
   * each day against the working hours; a day it would take past them comes
   * back `over`, nothing logged, unless `overtime` confirms it. `change`
   * (one): logged as edited.
   */
  'timesheet.acceptDrafts': Spec<
    {
      ids: string[];
      change?: {
        key: string;
        startedAt: number;
        seconds: number;
        comment?: string;
      };
      overtime?: boolean;
    },
    | { state: 'done'; count: number }
    | { state: 'over'; days: DayOver[] }
    | { state: 'nothing' }
  >;
  /** Drops drafts, undoable. */
  'timesheet.discardDrafts': Spec<{ ids: string[] }>;
  /** The Timesheet's selected drafts, dropped (⌫): `timesheet.discardDrafts`. */
  'timesheet.discardDraftsSelected': Spec;
  /**
   * Pins drafts: generating again and Auto-fit Drafts leave them as they
   * are (a move or resize pins too). Undoable.
   */
  'timesheet.pinDrafts': Spec<{ ids: string[] }>;
  /** The Timesheet's selected drafts, pinned: `timesheet.pinDrafts`. */
  'timesheet.pinDraftsSelected': Spec;
  /** Unpins drafts: generating again and Auto-fit may change them again. */
  'timesheet.unpinDrafts': Spec<{ ids: string[] }>;
  /** The Timesheet's selected drafts, unpinned: `timesheet.unpinDrafts`. */
  'timesheet.unpinDraftsSelected': Spec;
  /** Every draft the Timesheet shows (the day, week or month), logged (⇧A). */
  'timesheet.acceptAllDrafts': Spec;
  /** Every draft the Timesheet shows, dropped (⇧⌫). */
  'timesheet.discardAllDrafts': Spec;
  // Timers (docs/plans/playbooks.md › Timers): local only, undoable.
  /**
   * Starts a timer on an issue (now, or at `startedAt`, epoch ms). An issue
   * already timed keeps its running timer: `started` false.
   */
  'timers.start': Spec<
    {
      key: string;
      startedAt?: number;
      source?: TimerSource;
      /** Where it was started from; a window's default: `window`. */
      from?: TimerOrigin;
    },
    { id: string; started: boolean }
  >;
  /** Stop Other Timers: the issue's timer runs (started if it wasn't), every other one stops. */
  'timers.switch': Spec<
    { key: string; source?: TimerSource; from?: TimerOrigin },
    { id: string }
  >;
  /**
   * Stops running timers: these entries, and the running entries of `key`
   * or `keys`; at `at` (epoch ms) or now.
   */
  'timers.stop': Spec<
    { key?: string; keys?: string[]; ids?: string[]; at?: number },
    { stopped: number }
  >;
  /** Stops every running timer. */
  'timers.stopAll': Spec<void, { stopped: number }>;
  /**
   * Sets a timer entry's start or the time it holds (a drag, the dialog);
   * a running one runs on from there.
   */
  'timers.adjust': Spec<{ id: string; startedAt?: number; seconds?: number }>;
  /** Opens the dialog to add time you forgot to time, on the issue asked for or shown. */
  'timers.addTime': Spec<{ key: string } | undefined>;
  /**
   * Opens the Timesheet on the day of the issue's timer (today's), its
   * range kept, with the timer's entry selected.
   */
  'timers.show': Spec<{ key: string } | undefined>;
  /** Takes an issue off the sidebar's Timers until it runs again (×). */
  'timers.hide': Spec<{ key: string }>;
  /** Adds time the user forgot to time, to the issue's entry for that day. */
  'timers.add': Spec<
    { key: string; startedAt: number; seconds: number },
    { id: string }
  >;
  'issues.assignToMe': Spec<{ key: string }, BatchOutcome>;
  /**
   * A draft goes to Jira as a new issue, with its fields (`issueDraftPublish`),
   * and waits for Jira's answer: what it came to (its key in Jira, its `NEW-`
   * key while it waits, or Jira's reason, still a draft).
   */
  'issues.publishDraft': Spec<{ key: string }, DraftPublishOutcome>;
  /** Publishes a draft and opens what it came to (the window's). */
  'issues.publishDraftAndOpen': Spec<{ key: string }>;
  /** Drops a draft and everything under it; undoable (`issueDraftDiscard`). */
  'issues.discardDraft': Spec<{ key: string }, BatchOutcome>;
  /**
   * Publishes several drafts at once (a selection's menu): each waits for
   * Jira as one does, and comes back with its own outcome.
   */
  'issues.publishDrafts': Spec<{ keys: string[] }, DraftPublishOutcome[]>;
  /** Drops several drafts, as one undo step. Keys that aren't drafts are left. */
  'issues.discardDrafts': Spec<{ keys: string[] }>;
  /**
   * Changes the same field of several issues at once (a selection's menu,
   * ⌘K, MCP): each issue's own write, all of them one undo step. Comes back
   * once Jira answers or they're on their way, with the issues refused (by
   * the app or by Jira) and why.
   */
  'issues.assignMany': Spec<
    { keys: string[]; accountId: string | null; person?: Face },
    BatchOutcome
  >;
  /** A field set to one value on every issue (priority, epic, sprint, …). */
  'issues.setFieldMany': Spec<{ keys: string[] } & FieldEdit, BatchOutcome>;
  /**
   * Labels or fix versions added to and taken off every issue, the others
   * each has kept. Fix versions by name: each issue takes its own project's.
   */
  'issues.editListMany': Spec<
    {
      keys: string[];
      field: 'labels' | 'fixVersions';
      add?: string[];
      remove?: string[];
    },
    BatchOutcome
  >;
  /**
   * Moves several issues to a status, each by its own workflow
   * (`planBatchMove`): the moves that need nothing more are made, one undo
   * step; those whose screen wants more come back in `asks`, unmade.
   */
  'issues.moveMany': Spec<
    { keys: string[]; to: { id?: string; name: string } },
    BatchMoveOutcome
  >;
  'issues.unassign': Spec<{ key: string }, BatchOutcome>;

  // Changes not in Jira yet (docs/data-layer.md › Outbox)
  /** Sends a change Jira refused (or one waiting) again now. */
  'outbox.retry': Spec<{ id: number }>;
  /** Sends every change not in Jira yet now, and resumes pushing. */
  'outbox.retryAll': Spec;
  /** A change in conflict goes to Jira over what's there now. */
  'outbox.keepMine': Spec<{ id: number }>;
  /** Drops a change Jira hasn't taken and reads the issue again. */
  'outbox.discard': Spec<{ id: number }>;
  /**
   * The title bar's list of changes not in Jira yet and of what failed to
   * sync, each with its actions.
   */
  'outbox.showChanges': Spec;

  // What failed to sync from Jira (docs/data-layer.md › Sync status)
  /**
   * Reads these topics from Jira now, however fresh (⌘R: what the window
   * shows, `view.refresh`).
   */
  'sync.refresh': Spec<{ topics: Topic[] }>;
  /** Reads a topic that failed to sync again now. */
  'sync.retry': Spec<{ topic: Topic }>;
  /** Reads every topic that failed to sync again now. */
  'sync.retryFailed': Spec;
  /** Forgets a topic's failure and stops reading it until forced (an issue that's gone). */
  'sync.dismiss': Spec<{ topic: Topic }>;
  /** `sync.dismiss` for every failed read at once (old ones piled up). */
  'sync.dismissAll': Spec;
  /**
   * Everything an issue page shows, ready for offline: details and comment
   * threads, links and development, attachment images (default: every issue
   * in the assigned and involved lists, and in the sidebar's epics); only
   * `phases` when given (`FETCH_PHASES`); returns how many issues were stored.
   */
  'issues.fetchEverything': Spec<
    { keys?: string[]; phases?: FetchPhase[] } | undefined,
    number
  >;
  /** Stops a running Fetch Everything after the request in flight. */
  'issues.cancelFetchEverything': Spec;
  /**
   * Scans the linked repositories for the user's commits and reads their own
   * Jira activity (docs/plans/activity.md); with `ifStale` (a page shown),
   * only what is older than a couple of minutes.
   */
  'activity.refresh': Spec<{ ifStale?: boolean } | undefined>;
  /** A commit (a linked repository's, by name) on its remote's site; its sha copied without one. */
  'activity.openCommit': Spec<{ repo: string; sha: string }>;
  /** A branch on its remote's site; its name copied without one. */
  'activity.openBranch': Spec<{ repo: string; branch: string }>;
  /**
   * My work's Standup view at a day (today by default): the day's standup
   * notes (docs/plans/standup.md).
   */
  'standup.show': Spec<{ date?: string } | undefined>;
  /** My work's view: the user's issues, or the day's standup (its header's switch). */
  'activity.setView': Spec<{ view: ActivityView }>;
  /** The selected standup issue's signals, in a menu from its reason bar. */
  'standup.signals': Spec;
  /**
   * Copies a day's standup notes (today by default) as Markdown and says
   * so; returns the text.
   */
  'standup.copy': Spec<{ date?: string } | undefined, { text: string }>;
  /** Online only: runs JQL on Jira, stores the results, returns them. */
  'issues.jqlSearch': Spec<{ jql: string; limit?: number }, Issue[]>;
  /**
   * Online only: looks up one issue by key in Jira (⌘K's "Look up … in
   * Jira") and keeps it a while; `found: false` when Jira has no
   * such issue or the user can't see it.
   */
  /** `again`: asked by hand after it failed or found nothing. */
  'issues.lookup': Spec<
    { key: string; again?: boolean },
    { found: boolean; key: string }
  >;
  /** Changes some of one view's display options; main merges the change. */
  'issues.setDisplay': Spec<{
    view: string;
    change?: Partial<IssueDisplay>;
    /** Hides a status's empty board column, or shows it again (by name). */
    toggleStatus?: string;
  }>;
  /** Makes a view follow the default options again. */
  'issues.resetDisplay': Spec<{ view: string }>;
  /** Makes a view's current options the default for every view. */
  'issues.setDefaultDisplay': Spec<{ view: string }>;
  /** Changes some of the inbox's display options. */
  'inbox.setDisplay': Spec<{ change: Partial<InboxDisplay> }>;
  /**
   * Changes how one view shows (store `views`, shared/view-state.ts): its
   * layout, folded groups or filter; `undefined` drops a part.
   */
  'views.set': Spec<{ view: string; change: Partial<ViewState> }>;
  /** Folds one of a view's groups, or unfolds it again. */
  'views.toggleFold': Spec<{ view: string; group: string }>;
  /** Changes some of the Timesheet's display options. */
  'timesheet.setDisplay': Spec<{ change: Partial<WeekDisplay> }>;

  // The Search page (docs/plans/shell-redesign.md › 5, docs/ui-structure.md ›
  // Search).
  /**
   * Shows the Search page in the main window, on `query` (focusing its
   * field when it shows already); opens the window if needed. MCP and
   * plugins run it too.
   */
  'search.open': Spec<{ query?: string } | undefined>;
  /**
   * Forgets the recent searches the empty Search page lists (Recently
   * viewed's search pages; tabs keep theirs). An undo step from a window.
   */
  'search.clearHistory': Spec;
  /** The window's side of `search.open`: shows or focuses its Search page. */
  'search.show': Spec<{ query?: string } | undefined>;
  /**
   * Online only: Jira's text search (`text ~`) on the query's plain words;
   * stores each issue found as one looked up by key (the `searched` list)
   * and returns their keys, newest first (default 20, at most 50). A
   * failure goes to the Errors page and is thrown. `typing` (⌘P, the link
   * pickers, as the user types): the last word a prefix, summary,
   * description and comments, default 8, the issues returned too and stored
   * in no list, a failure only thrown.
   */
  'search.jira': Spec<
    { query: string; limit?: number; again?: boolean; typing?: boolean },
    { keys: string[]; issues?: Issue[] }
  >;
  /** The Search page's Search Jira, on its query: its button and ⌘K. */
  'search.searchJiraShown': Spec;

  // Tabs (main; docs/commands.md › Tabs). Each changes the `tabs` store;
  // the window decides what to show after. Without an id they act on the
  // tab the main window shows (`nav.shown`).
  /**
   * Opens a new tab on a page (or an issue's): an undo step from a window,
   * unless `quiet` (a window's first tab). `history`: back and forward it
   * starts with. Returns its id.
   */
  'tabs.open': Spec<
    {
      page?: string;
      key?: string;
      pinned?: boolean;
      history?: PlaceHistory | null;
      quiet?: boolean;
    },
    { id: string }
  >;
  /** Shows a page in a tab, after what it showed (not an undo step). */
  'tabs.navigate': Spec<{ id: string; page: string }>;
  /** Back (-1) or forward (+1) in a tab's history. */
  'tabs.step': Spec<{ id: string; by: 1 | -1 }>;
  /** Records a page (or an issue's) as just viewed, for Recently viewed and ⌘P. */
  'tabs.visit': Spec<{ key?: string; page?: string }>;
  /** Closes tabs by id, or the tabs showing these issues; none: the shown one. */
  'tabs.close': Spec<{ ids?: string[]; keys?: string[] } | undefined>;
  /** Closes every unpinned tab but this one. */
  'tabs.closeOthers': Spec<{ id?: string } | undefined>;
  /** Closes every unpinned tab. */
  'tabs.closeAll': Spec;
  /**
   * Pins or unpins a tab: by id, or an issue (unpinning, every tab on it;
   * pinning, the shown tab on it, else one on it, else a new one); neither:
   * the shown one.
   */
  'tabs.setPinned': Spec<{ id?: string; key?: string; pinned: boolean }>;
  /** Moves a tab before another, or to the end of its part of the strip (a drag). */
  'tabs.move': Spec<{ id: string; before?: string | null }>;
  /**
   * The tab closed last this session back where it was, with its history,
   * shown in the window that asked (⇧⌘T), as a browser does; its id, or
   * null when none is left.
   */
  'tabs.reopen': Spec<undefined, { id: string } | null>;
  // Tabs (window).
  /** A new tab on the "Open to" page (⌘T, the strip's +). */
  'tabs.new': Spec;
  /** Shows a tab in this window. */
  'tabs.show': Spec<{ id: string }>;
  /** Closes the window it's run from. */
  'window.close': Spec;
  'tabs.next': Spec;
  'tabs.previous': Spec;
  /** Pins or unpins the shown tab. */
  'tabs.togglePin': Spec;
  /**
   * Opens an issue in a new tab: `key`, else the one shown (on its page, or
   * in a list's panel: Inbox, My work…).
   */
  'issues.openInTab': Spec<{ key?: string } | undefined>;
  /** Opens Recently viewed, under the title bar's clock: any page, newest first. */
  'nav.recent': Spec;
  /** Opens the issue's web links in the browser. */
  'issues.openWebLinks': Spec<{ key: string }>;
  /** Starts adding a web link to the issue, where it's shown (its page's Links). */
  'issues.addWebLink': Spec<{ key: string }>;
  /** Removes a web link added here (`id`), in Jira too; undoable from a window. */
  'issues.removeWebLink': Spec<{ key: string; id: string }, BatchOutcome>;
  /** ⌘P: go to an issue, recent first. */
  'view.quickOpen': Spec;
  /**
   * Search from anywhere (preference `spotlightShortcut`, ⌥Space in any
   * app): the main window in front, its ⌘K open.
   */
  'app.showFinder': Spec;

  // Window UI
  'view.toggleSidebar': Spec;
  /** Closes the sidebar entirely (no rail), or opens it as it was. */
  'view.toggleSidebarClosed': Spec;
  /**
   * Folds the sidebar row `key` and every row under it; a section's rows
   * only, its heading staying open. No key: every section's (`foldAllUnder`).
   */
  'sidebar.collapseAll': Spec<{ key?: string } | undefined>;
  /** Unfolds the sidebar row `key` and every row under it; no key, all. */
  'sidebar.expandAll': Spec<{ key?: string } | undefined>;
  'view.toggleSidePanel': Spec;
  /**
   * The peek of a page with no rail (My work, Search, Standup): the issue
   * under the cursor beside the list, or closed; the header's toggle runs
   * it, as Space does on a row.
   */
  'view.togglePeek': Spec;
  /** Opens ⌘K (closes it if open); with `query`, open with that typed. */
  'view.focusSearch': Spec<{ query?: string } | undefined>;
  /**
   * Find in page (⌘F): opens the find bar over the page, or selects its text
   * when open. Every page and the side panel; matches are highlighted.
   */
  'page.find': Spec;
  /** The find bar's next match (⌘G, ↵ in the bar), wrapping round. */
  'page.findNext': Spec;
  /** The find bar's previous match (⇧↵ in the bar), wrapping round. */
  'page.findPrevious': Spec;
  /** Closes the find bar and clears its highlights (Esc in the bar). */
  'page.closeFind': Spec;
  'nav.back': Spec;
  'nav.forward': Spec;
  /** Shows a page by id (`inbox`, `my-work`, `timesheet`, `epic:ONE-12`). */
  'nav.open': Spec<{ page: string }>;
  /** The pages, each its own command so each has a shortcut (⌘1–⌘7). */
  'nav.inbox': Spec;
  'nav.myWork': Spec;
  /** Open issues in the site's projects that nobody has (docs/plans/projects.md). */
  'nav.triage': Spec;
  /**
   * The Releases page: each release line's shipped, current and next
   * release with their issues (docs/plans/releases-page.md).
   */
  'nav.releases': Spec;
  'nav.timesheet': Spec;
  'nav.activity': Spec;
  'nav.rules': Spec;
  'nav.assistant': Spec;
  /** The Skills page (Assistant › Skills). */
  'nav.skills': Spec;
  /**
   * Stops Relay's data process (the read worker, docs/data-layer.md › Read
   * worker), so the database file can go; windows read from main after.
   */
  'reads.stop': Spec;
  // An epic's decision record (docs/plans/decision-record.md): Relay only.
  /**
   * Records a decision on an epic: its text, when (epoch ms; default the
   * source comment's time, else now), who (default the comment's author)
   * and where it was made. From a window, an undo step. Returns its id.
   */
  'decisions.add': Spec<
    {
      epicKey: string;
      text: string;
      decidedAt?: number;
      decidedBy?: Person | null;
      source?: DecisionSource | null;
    },
    { id: string }
  >;
  /** Changes a decision's text, date or who decided (an undo step from a window). */
  'decisions.change': Spec<{
    id: string;
    text?: string;
    decidedAt?: number;
    decidedBy?: Person | null;
  }>;
  /** Removes a decision (an undo step from a window). */
  'decisions.delete': Spec<{ id: string }>;
  /**
   * Opens the decision dialog prefilled from an issue (its epic, or itself
   * when it's one) and, with `commentId`, that comment: `text` (else the
   * selection, else the comment's words), its author and time. Saving runs
   * `decisions.add`.
   */
  'decisions.record': Spec<{ key: string; commentId?: string; text?: string }>;
  /** Opens one of an epic's decisions in the decision dialog; saving runs `decisions.change`. */
  'decisions.edit': Spec<{ epicKey: string; id: string }>;
  /**
   * A list key pressed outside a list (⌘↵, ⇧⌘C), ⌘L or ⇧⌘J: runs it on the
   * issue the window shows, its page's or its open panel's.
   */
  'issues.runOnSelected': Spec<{
    id:
      | 'issues.openInBrowser'
      | 'issues.copyLink'
      | 'issues.addRelation'
      | 'issues.openInAgent';
  }>;
  /**
   * The main window tells main which page and tab it shows (store
   * `app.page`): undo returns to it, tab commands without an id act on it.
   */
  'nav.shown': Spec<{ page: string; tab?: string | null }>;
  /** What is open on the page (the Inbox item, a list's issue), kept for the next launch. */
  /** What is open on the shown page; `lists` merged by page (null forgets one). */
  'nav.rememberSelection': Spec<
    Omit<Place, 'page' | 'lists'> & {
      lists?: Record<string, string | null> | null;
    }
  >;
  /** Undo / redo going back to where a step was made: the tab showing it, else here. */
  'nav.revisit': Spec<{ page: string }>;
  'view.showSidePanel': Spec;
  /**
   * A list's X: ticks or unticks the row under the cursor (Inbox), or
   * adds it to or takes it out of the selection (issue lists and boards).
   * From ⌘K, the open item.
   */
  'list.toggleSelect': Spec;
  /**
   * A list's Esc, or a click on the empty space under its rows, cards or
   * columns: nothing selected (Inbox: no row ticked), so the page's
   * selection is its own again (an epic's page: the epic, for the side
   * panel and its Assistant).
   */
  'list.clearSelection': Spec;
  // Inbox: act on the selected items.
  'inbox.doneSelected': Spec;
  'inbox.dismissSelected': Spec;
  'inbox.snoozeSelected': Spec;
  /** Snoozes the selected items until a time or a condition. */
  'inbox.snoozeSelectedUntil': Spec<{
    until?: number;
    condition?: SnoozeCondition;
  }>;
  'inbox.wake': Spec<{ ids: string[] }>;
  /** These items done: they leave Inbox (an undo step from a window). */
  'inbox.done': Spec<{ ids: string[] }>;
  /** These items Not mine: they leave Inbox (an undo step from a window). */
  'inbox.dismiss': Spec<{ ids: string[] }>;
  /** These items snoozed until a time or a condition (an undo step from a window). */
  'inbox.snooze': Spec<{
    ids: string[];
    until?: number;
    condition?: SnoozeCondition;
  }>;
  /**
   * "Hide changes like this": a rule pre-filled from one of an item's events
   * (its latest when `eventId` is absent; the open item when no params), in a
   * modal (docs/rules.md › Rule from an event). `event` passes one the item
   * doesn't hold (an older change, from Activity).
   */
  'rules.fromEvent': Spec<
    { itemId: string; eventId?: string; event?: InboxEvent } | undefined
  >;
  /** Opens an item again after an undo brought it back. */
  'inbox.reveal': Spec<{ ids: string[] }>;
  'inbox.comment': Spec;
  /** Marks the selected items read, or unread if they all are read. */
  'inbox.toggleReadSelected': Spec;
  /** These items read if any is unread, else back to unread. */
  'inbox.toggleRead': Spec<{ ids: string[] }>;
  /** An Inbox item unread again from one of its changes (`from`, epoch ms) on. */
  'inbox.markUnreadFrom': Spec<{ id: string; from: number }>;
  // Inbox: act on every listed item (the ⋯ menu).
  'inbox.markAllRead': Spec;
  'inbox.markAllUnread': Spec;
  /** Marks every read item done. */
  'inbox.clearRead': Spec;
  /** Marks every item done. */
  'inbox.clearAll': Spec;
  /** Shows or hides the Snoozed section. */
  'inbox.toggleSnoozed': Spec;
  /** An issue view as a list (an epic page: its Issues tab). */
  'issues.showList': Spec;
  /** An issue view as a board (an epic page: its Board tab). */
  'issues.showBoard': Spec;
  /** An epic page's issues on a timeline: burn-up and Gantt. */
  'issues.showTimeline': Spec;
  // The Calendar layout (docs/plans/notion-obsidian.md § 7).
  /** An issue view as a calendar: each issue on its due date. */
  'issues.showCalendar': Spec;
  /** Shows or hides the calendar feed's events on the issue calendar. */
  'issues.toggleCalendarEvents': Spec;
  /** Which of their dates places issues on the calendar. */
  'issues.calendarBy': Spec<{ by: CalendarBy }>;
  /** Opens the epic page's people list, to filter its issues by assignee. */
  'epics.choosePeople': Spec;
  /** Filters the epic page to your issues, or back to everyone's. */
  'epics.onlyMine': Spec;
  /** Shows every issue of the epic again. */
  'epics.clearPeople': Spec;
  /**
   * Opens the filter bar's Filter menu (an epic's page, My work): the
   * fields to filter by, each its values; `field` opens that one's.
   */
  'issues.addFilter': Spec<{ field?: FilterField } | undefined>;
  /** Clears every filter of the shown issue view, people included. */
  'issues.clearFiltersSelected': Spec;
  /** Sets one field's filter values of a view (none: lets all through); undoable. */
  'issues.setFilter': Spec<{
    view: string;
    field: FilterField;
    values: string[];
    /** Not an undo step (filters kept from before, moved over). */
    quiet?: boolean;
  }>;
  /**
   * One value of a view's filter on or off, from the filters as they are now
   * (several toggled in one open menu each count); a field that takes one
   * value (a date window) takes it in place of its value. Undoable.
   */
  'issues.toggleFilter': Spec<{
    view: string;
    field: FilterField;
    value: string;
  }>;
  /** Clears every filter of a view; undoable. */
  'issues.clearFilters': Spec<{ view: string }>;
  /** Adds someone (an account id, or `none`: unassigned) to the epic's filter, or takes them out. */
  'epics.togglePerson': Spec<{ id: string }>;
  /**
   * An issue's event in the page's side panel (a draft's or the Activity
   * page's signal): its Activity tab (a comment's, Comments) scrolled to it,
   * by id, else by time (drafts made before ids); `tab` for one with no event
   * there (a worklog: Worklogs).
   */
  'panel.showEvent': Spec<{
    key: string;
    id?: string;
    at: number;
    tab?: 'activity' | 'worklogs';
  }>;
  /**
   * The shown page's View options (an issue view's, Inbox's, the
   * Timesheet's): the page answers, with its own menu.
   */
  'view.displayOptions': Spec;
  /**
   * Flips the shown issue view's ordering between ascending and descending
   * (its `direction` display option, so it's kept per view).
   */
  'issues.toggleSortDirection': Spec;
  /** An epic's Timeline: zoom the Gantt in, out, or back to fit the width. */
  'timeline.zoomIn': Spec;
  'timeline.zoomOut': Spec;
  'timeline.zoomFit': Spec;
  /** Scrolls a Timeline's weeks to today, zoomed to weeks when it fits the width. */
  'timeline.today': Spec;
  /**
   * Flips an issue's Comments and Activity between newest and oldest first
   * (preference `threadOldestFirst`, for every issue).
   */
  'issues.toggleThreadOrder': Spec;
  /**
   * An issue's Worklogs tab between the user's own and everyone's
   * (preference `worklogsMineOnly`, for every issue).
   */
  'issues.toggleOwnWorklogs': Spec;
  /** Main: the tab strip with one tab too (preference `alwaysShowTabs`). */
  'view.toggleAlwaysShowTabs': Spec;
  /** The issue views' ⋯ menu (fetch all details, refresh). */
  'timesheet.previous': Spec;
  'timesheet.next': Spec;
  'timesheet.today': Spec;
  /** Shows one day (the given ISO date, or the current one). */
  'timesheet.showDay': Spec<{ date?: string } | undefined>;
  'timesheet.showWeek': Spec;
  'timesheet.showMonth': Spec;

  // Rules (main): the engine and files.
  /**
   * A dry run of every kind of rule over the stored data: the given rules
   * (default: every enabled one) over the given issues (default: every
   * involved issue). Nothing is stored (MCP `preview_rules`).
   */
  'rules.run': Spec<
    { ruleIds?: string[]; issueKeys?: string[] } | undefined,
    RunResult
  >;
  /** Saves rules to a JSON file the user picks (all rules when `ids` is absent). */
  'rules.export': Spec<{ ids?: string[] } | undefined>;
  /** Asks for a rules file and returns its rules, each marked against the current list. */
  'rules.readImport': Spec<void, RulesImportPreview | null>;
  // Automation (Rules, Playbooks, Skills: one page, three views). Each list's
  // commands are one set that takes its `kind`, the shown view's when left
  // out (a key, a menu on its page); a row in ⌘K names its kind.
  /** A new one, opened in the editor. */
  'automation.new': Spec<AutomationTarget>;
  /** Opens its view with this one in the editor. */
  'automation.edit': Spec<{ kind: AutomationKind; id: string }>;
  /** The open one, copied (⌘D). */
  'automation.duplicate': Spec<AutomationTarget>;
  /** The open (or selected) ones go, an undo step (⌘⌫). */
  'automation.delete': Spec<AutomationTarget>;
  /** Saves the open one's edits (⌘S). */
  'automation.save': Spec<AutomationTarget>;
  /** Drops the open one's unsaved edits. */
  'automation.restore': Spec<AutomationTarget>;
  /** Exports the open one to a file. */
  'automation.exportSelected': Spec<AutomationTarget>;
  /** The import flow: a file picker, then the checklist. */
  'automation.import': Spec<AutomationTarget>;
  // Rules (window): the Rules page.
  /**
   * Re-check Inbox: asks what re-deciding the stored changes of the last 30
   * days with the saved rules would move, then applies them (undoable).
   * Rule changes otherwise apply only to events from then on.
   */
  'rules.resort': Spec;
  /**
   * Main: rules run after each sync, or only on schedule and on demand
   * (preference `rulesRunAfterSync`; the Rules page's menu).
   */
  'rules.toggleRunAfterSync': Spec;
  /**
   * Window: the Testing instructions condition's field and template
   * (preferences `testField`, `testTemplate`) in a dialog; the condition's
   * own value in a rule opens the same.
   */
  'rules.editTestingInstructions': Spec;
  /**
   * Main: what deciding the stored changes of the last 30 days with `rules`
   * (the whole list as it would be; absent: as saved) would move in Inbox.
   */
  'rules.saveImpact': Spec<{ rules?: Rule[] } | undefined, SaveImpact>;
  /**
   * Main: a draft's heads-up among the other rules (docs/rules.md ›
   * Heads-up), its examples and what saving it would move in Inbox.
   * `replaces`: the saved rule it edits (else the one with its id, if any;
   * a new rule goes first). Nothing changes.
   */
  'rules.check': Spec<{ rule: Rule; replaces?: string }, RuleCheck>;
  /** Main: the stored statuses a spoken name may mean, best first. */
  'rules.findStatus': Spec<{ query: string; project?: string }, StatusMatch[]>;
  /** Main: a rule built from an agent's description. */
  'rules.draft': Spec<{ spec: RuleSpec }, RuleDraftResult>;
  /** Window: "Notify me when…" for an issue (the shown one when no params). */
  'rules.forIssue': Spec<{ key: string } | undefined>;
  /**
   * Window: a rule draft in the rule dialog (Rule from an event's), to edit
   * and create: the Assistant's rule card's Edit….
   */
  'rules.openDraft': Spec<{ rule: Rule; title?: string }>;
  // Rules (window): act on the selected rule.
  'rules.toggle': Spec;

  // Settings (docs/settings.md)
  /** Opens the Settings modal, on a section and optionally a row. */
  'settings.open': Spec<
    { section?: SettingsSectionId; row?: string } | undefined
  >;
  'settings.close': Spec;
  /** Changes one preference; main normalises and applies it. */
  'settings.set': Spec<{
    key: PreferenceKey;
    value: Preferences[PreferenceKey];
  }>;
  /** Every preference back to its default (the theme too). */
  'settings.reset': Spec;
  /**
   * Clears what was picked in Settings › Data › Clear data: Jira copies are
   * downloaded again; the user's own data (Inbox, seen marks…) is gone.
   */
  'settings.clearData': Spec<{ targets: ClearDataTarget[] }>;
  /** Signs out and deletes all local data, rules and settings. */
  'settings.removeAllData': Spec;
  'settings.showDatabase': Spec;
  'settings.showLogs': Spec;

  // Attachments (features/attachments.ts): images show in the app, every
  // other file opens in Jira in the browser.
  /** Opens an attachment in Jira (the browser downloads it). */
  'attachments.openInJira': Spec<{ id: string }>;
  /** Copies a PNG or JPEG attachment, whole, as a picture (`copyableImage`). */
  'attachments.copyImage': Spec<{ id: string }>;
  /** Deletes cached images not viewed in the last 7 days. */
  'attachments.clearOld': Spec;
  /** Deletes cached images over 5 MB. */
  'attachments.clearLarge': Spec;
  /** Deletes every cached image. */
  'attachments.clearAll': Spec;

  // MCP server (docs/mcp-server.md): clients are managed in Settings.
  /** Adds a client and copies its config; returns its id. */
  'mcp.addClient': Spec<{ kind: McpClientKind }, string>;
  'mcp.renameClient': Spec<{ id: string; label: string }>;
  /** What one client may do, within the server's mode. */
  /** Copies the client's config snippet, token included. */
  'mcp.copyConfig': Spec<{ id: string }>;
  /**
   * Copies the token on an explicit click, cleared from the clipboard after
   * a minute; it never reaches a window.
   */
  'mcp.revealToken': Spec<{ id: string }>;
  /** A new token; the old one stops working. */
  'mcp.regenerateToken': Spec<{ id: string }>;
  'mcp.removeClient': Spec<{ id: string }>;

  // The browser bridge (docs/plans/browser-bridge.md): pages open in Chrome,
  // through Relay's extension, on the sites it's on for.
  /**
   * Writes the extension's native host for every Chromium browser found
   * (macOS and Linux); the browsers it was written for.
   */
  'browser.install': Spec<void, { browsers: string[] }>;
  /**
   * The tabs on sites the extension is on for, each with its tools when
   * last read; with none, `note` says why (no browser connected, or no site
   * turned on).
   */
  'browser.tabs': Spec<
    void,
    { browsers: number; tabs: BrowserTab[]; note?: string }
  >;
  /** A tab's WebMCP tools, read now. */
  'browser.pageTools': Spec<
    { tab: string },
    { tab: string; url: string; tools: PageTool[]; note?: string }
  >;
  /**
   * Runs a page's tool with `input`: its result (null when it navigated),
   * where the tab is after, and the page's tools then (a new page's, once
   * it registered them).
   */
  'browser.pageCall': Spec<
    { tab: string; tool: string; input?: Record<string, unknown> },
    {
      tab: string;
      result: string | null;
      navigated: boolean;
      url: string;
      tools: PageTool[];
      note?: string;
    }
  >;
  /**
   * Waits until the tab's page has tools (other than `except`, the names it
   * had), up to `timeoutMs` (10s by default); its tools then.
   */
  'browser.waitForTools': Spec<
    { tab: string; except?: string[]; timeoutMs?: number },
    { tab: string; url: string; tools: PageTool[]; timedOut: boolean }
  >;
  /**
   * Pictures the tab (what it shows, the whole page, or one element) and
   * keeps it in Relay's captures folder (on this computer only); the
   * capture and its file.
   */
  'browser.screenshot': Spec<
    { tab: string; by?: string } & ShotArea,
    { tab: string; capture: ScreenshotCapture; path: string }
  >;
  /**
   * Starts recording the tab's network and console (`bodies`: keep text
   * responses' bodies); Chrome's debugging bar shows until it stops.
   */
  'browser.recordStart': Spec<
    { tab: string; bodies?: boolean },
    { tab: string; recording: true }
  >;
  /**
   * Stops recording: a HAR with the noise left out and secrets redacted (as
   * `HarOptions` say), and the console, kept in Relay's captures folder; the
   * capture, its files, and what went wrong in short.
   */
  'browser.recordStop': Spec<
    { tab: string; by?: string } & HarOptions,
    {
      tab: string;
      capture: RecordingCapture;
      path: string;
      consolePath: string;
      summary: ReturnType<typeof recordingSummary>;
    }
  >;
  /**
   * Starts a video of what the tab shows (up to `maxWidth` × `maxHeight` at
   * `fps`), until `browser.videoStop`, the extension's popup, or 10 minutes.
   */
  'browser.videoStart': Spec<
    { tab: string } & Partial<VideoOptions>,
    { tab: string; recording: true }
  >;
  /** Stops it and keeps the video in Relay's captures folder: the capture and its file. */
  'browser.videoStop': Spec<
    { tab: string; by?: string },
    { tab: string; capture: VideoCapture; path: string }
  >;
  /** Opens a capture's file (a picture, a recording's HAR, a video) in its app. */
  'browser.openCapture': Spec<{ id: string }>;
  /**
   * Opens a URL on a site the extension is on for: in `tab`, or in a new
   * tab; the page's tools once it has them.
   */
  'browser.open': Spec<
    { url: string; tab?: string },
    { tab: string; url: string; tools: PageTool[]; note?: string }
  >;
  /** The tab's page as an outline of its accessibility tree, each element with its ref. */
  'browser.snapshot': Spec<{ tab: string }, PageSnapshot & { tab: string }>;
  /**
   * Trusted input on the tab's page (a click, typing, a key, a scroll, a
   * hover) on an element of its snapshot by ref; the snapshot after.
   */
  'browser.act': Spec<
    { tab: string; act: PageAct },
    PageSnapshot & { tab: string }
  >;
  /**
   * Lets AI assistants act in the browser on `host` (`browserSites`) from
   * now on, then runs `then`, the browser call that asked: what approving
   * the review's "Let … act on host" does.
   */
  'browser.allowSite': Spec<
    { host: string; then?: { command: string; params?: unknown } },
    unknown
  >;
  /** Takes `host` off the sites AI assistants may act on without asking. */
  'browser.forgetSite': Spec<{ host: string }>;
  /** Goes back a page in the tab; that page's tools. */
  'browser.back': Spec<
    { tab: string },
    { tab: string; url: string; tools: PageTool[]; note?: string }
  >;
  /**
   * The user's turn in the tab (a payment, a check the agent mustn't do):
   * the extension's popup and a toast say `message`; it waits until the
   * page moves on, the user says Done, or `timeoutSeconds` (600) pass.
   */
  'browser.waitForUser': Spec<
    { tab: string; message: string; timeoutSeconds?: number },
    {
      tab: string;
      url: string;
      tools: PageTool[];
      /** What ended the wait. */
      ended: 'page changed' | 'done' | 'timed out';
    }
  >;
  /** Copies a capture's picture to the clipboard. */
  'browser.copyCapture': Spec<{ id: string }>;
  /** Shows a capture's file in Finder (Explorer, the file manager). */
  'browser.revealCapture': Spec<{ id: string }>;

  // Plugins (docs/plugins.md)
  /**
   * Runs a plugin's command (`<plugin>.<name>`, `pluginCommandId`) with a
   * slot's `context` when a contribution ran it, else its `params`; its
   * result. Refused while the plugin is off.
   */
  'plugins.run': Spec<
    {
      command: string;
      params?: unknown;
      context?: unknown;
      /** Where it was run from (a click is the window's, ⌘K the palette's, MCP or the Assistant a tool). */
      origin?: PluginOrigin;
    },
    unknown
  >;
  /** What a plugin may do (Settings › Access): never more than it asks for. */
  'plugins.setAccess': Spec<{ plugin: string; access: AccessLevel }>;
  /** Lets a plugin whose process crashed or hung run again. */
  'plugins.restart': Spec<{ plugin: string }>;

  // Error log (docs/data-layer.md › Error log)
  /** The Errors page: every error kept, newest first. */
  'nav.errors': Spec;
  /** Copies one error's details as text, for a bug report. */
  'errors.copy': Spec<{ id: number }>;
  /** Empties the error log. */
  'errors.clear': Spec;
  /** Drops these errors from the log. */
  'errors.delete': Spec<{ ids: number[] }>;
  /** Every error has been seen: the sidebar's count goes (the page's visit). */
  'errors.markSeen': Spec;
  /** The selected error's issue, in its tab. */
  'errors.openIssue': Spec;
  /** Tries the selected error's change again (`outbox.retry`). */
  'errors.retryChange': Spec;
  /** Discards the selected error's change (`outbox.discard`). */
  'errors.discardChange': Spec;
  /** Restarts the selected error's plugin (`plugins.restart`). */
  'errors.restartPlugin': Spec;
  /** Copies the selected error's details (`errors.copy`). */
  'errors.copySelected': Spec;
  /** Drops the selected errors from the log (`errors.delete`). */
  'errors.deleteSelected': Spec;

  // The Captures page (docs/plans/browser-bridge.md › Captures).
  'nav.captures': Spec;
  /** Opens the selected capture in its app (`browser.openCapture`). */
  'captures.openSelected': Spec;
  /** Shows the selected capture's file in Finder (`browser.revealCapture`). */
  'captures.revealSelected': Spec;
  /** Copies the selected screenshot (`browser.copyCapture`). */
  'captures.copySelected': Spec;
  /** Deletes the selected captures (mutation `captureDelete`, undoable). */
  'captures.deleteSelected': Spec;
  /** Opens the captures folder in Finder (Explorer, the file manager). */
  'captures.showFolder': Spec;
  /**
   * Attaches a capture's files to an issue, through the outbox (a
   * recording's HAR and console both): the names they have there. A
   * recording that kept its secrets is refused.
   */
  'captures.attach': Spec<
    { id: string; key: string },
    { key: string; attached: string[] }
  >;
  /** Picks an issue to attach the selected capture to (`captures.attach`). */
  'captures.attachSelected': Spec;
  /**
   * Copies handover comments as one message, each under its issue (the
   * waiting issues' prefilled ones when none are given); returns the text.
   */
  'handover.copy': Spec<
    { comments?: HandoverComment[]; date?: string } | undefined,
    { text: string }
  >;
  /**
   * Accepts one of an issue's triage suggestions
   * (docs/plans/triage-suggestions.md): runs the real verb with its value
   * (the epic change, the assignment, a Duplicate link), so the outbox,
   * offline and undo are theirs. `value` makes sure it's still the one
   * suggested; without it, whatever is suggested now.
   */
  'triage.accept': Spec<
    { key: string; kind: TriageKind; value?: string },
    TriageAccepted
  >;
  /**
   * Accepts every Epic and Assignee suggestion of these issues, else of
   * every issue on Triage's list (⇧⌥Y), one undo step (Same words stays the
   * user's).
   */
  'triage.acceptAll': Spec<{ keys: string[] } | undefined, TriageAccepted>;
  /** Dismisses a suggestion: that value never returns for that issue; undoable. */
  'triage.dismiss': Spec<{ key: string; kind: TriageKind; value?: string }>;
  /**
   * Accepts an issue's suggested epic (⇧⌥E on a Triage row), or each of
   * the selection's (`keys`), one undo step.
   */
  'triage.acceptEpic': Spec<{ key: string; keys?: string[] }, TriageAccepted>;
  /**
   * Accepts an issue's suggested assignee (⇧⌥O on a Triage row), or each
   * of the selection's (`keys`), one undo step.
   */
  'triage.acceptAssignee': Spec<
    { key: string; keys?: string[] },
    TriageAccepted
  >;
  /**
   * Accepts the Epic and Assignee suggestions of the row, or of the
   * selection (`keys`), one undo step (⌥Y).
   */
  'triage.acceptSuggestions': Spec<
    { key: string; keys?: string[] },
    TriageAccepted
  >;
  /**
   * Dismisses the row's Epic and Assignee suggestions (⇧⌥D), or the
   * selection's (`keys`), one undo step.
   */
  'triage.dismissSuggestions': Spec<{ key: string; keys?: string[] }>;

  // Release readiness (shared/release-readiness.ts): a project's release
  // against its git tags. `main` ones take explicit targets; the window's
  // act on the project page's shown release and selection.
  /**
   * Moves issues from a release to the one after it (`nextRelease`), as
   * `issues.editListMany` does; `to`: null when there's none.
   */
  'releases.moveToNext': Spec<
    {
      keys: string[];
      /** The release's project; none: each issue's own (a release across projects). */
      project?: string;
      release: string;
    },
    { to: string | null; outcome: BatchOutcome | null }
  >;
  /** Adds a release to issues' fix versions (each keeps what it has). */
  'releases.add': Spec<{ keys: string[]; release: string }, BatchOutcome>;
  /**
   * Moves a done issue back to work: the first In progress status its
   * workflow leads to, else To do (`reopenTarget`), through `issues.move`.
   * `to`: null with `reason` when there's no way back from here.
   */
  'releases.reopen': Spec<
    { key: string },
    { to: IssueStatus | null; outcome: MoveOutcome | null; reason?: string }
  >;
  /** Copies a release's notes draft as Markdown; returns the text. */
  /** Without `project`: the release's notes across every project it's in. */
  'releases.copyNotes': Spec<
    { project?: string; release: string },
    { text: string }
  >;
  /** Sets one line of a release's notes (local only); null or empty: the summary again. */
  'releases.setNote': Spec<{
    project: string;
    release: string;
    key: string;
    text: string | null;
  }>;
  /**
   * Shows a release's page, across every project it's in, by any of its
   * names (`4.2`, `v4.2.0`): in the window's tab, or a new one with `tab`
   * (docs/plans/releases.md).
   */
  'releases.open': Spec<{ name: string; tab?: boolean }>;
  /** The shown release's selected issues to the next release. */
  'releases.moveToNextSelected': Spec<SelectionField>;
  /** The selected issues into the shown release. */
  'releases.addSelected': Spec<SelectionField>;
  /** The selected done issue back to work (`releases.reopen`). */
  'releases.reopenSelected': Spec<{ key: string }>;
  /** Copies the shown release's notes (`releases.copyNotes`). */
  'releases.copyNotesSelected': Spec;
}

/** What Accept made: each issue's changes, and what couldn't be. */
export interface TriageAccepted {
  accepted: { key: string; kind: TriageKind; value: string; label: string }[];
  refused: { key: string; error: string }[];
}

/** One rule of an import file, against the current list. */
export interface RulesImportEntry {
  rule: Rule;
  state: 'new' | 'replaces' | 'unchanged';
  /** Statuses this Jira site doesn't have (the rule would arrive turned off). */
  unknownStatuses: string[];
}

export interface RulesImportPreview {
  fileName: string;
  entries: RulesImportEntry[];
}

export type CommandId = keyof CommandMap;
export type CommandParams<K extends CommandId> = CommandMap[K]['params'];
export type CommandResult<K extends CommandId> = CommandMap[K]['result'];

/** The commands that run with no params: a menu row or a button runs one by id alone. */
export type PlainCommandId = {
  [K in CommandId]: undefined extends CommandParams<K> ? K : never;
}[CommandId];

/** A command with its params, paired, so a call kept to run later is checked where it's made. */
export type CommandCall =
  | { [K in CommandId]: { id: K; params: CommandParams<K> } }[CommandId]
  | { id: PlainCommandId; params?: undefined };

export interface CommandSpec<K extends CommandId = CommandId> {
  host: CommandHost;
  /** Menu label and command palette title. */
  title: string;
  /** How the command palette offers it; without it, the palette never does. */
  palette?: PaletteSpec<K>;
}

/** The Automation page's kinds: its views' lists. */
export type AutomationKind = 'rule' | 'skill' | 'playbook';

/** An Automation list command's target: its kind, else the shown view's. */
export type AutomationTarget = { kind?: AutomationKind } | undefined;

/** What a selection command acts on (see `PaletteSpec.appliesTo`). */
export type SelectionKind =
  | 'inboxItem'
  | 'issue'
  | 'rule'
  | 'skill'
  | 'playbook'
  | 'error'
  | 'capture';

/** The palette's sections for global commands, in display order. */
export const PALETTE_SECTIONS = {
  go: 'Go to',
  view: 'View',
  inbox: 'Inbox',
  tabs: 'Tabs',
  calendar: 'Calendar',
  rules: 'Rules',
  skills: 'Skills',
  playbooks: 'Playbooks',
  assistant: 'Assistant',
  timers: 'Timers',
  app: 'App',
} as const;
export type PaletteSection = keyof typeof PALETTE_SECTIONS;

/**
 * A command's place in the command palette: either a global command in a
 * section, or a selection command listed under the page's current selection.
 */
export interface PaletteSpec<K extends CommandId> {
  /** Global command: the section it lists under. */
  section?: PaletteSection;
  /**
   * Selection command: what it acts on. `inboxItem` and `rule` commands take
   * no params (they act on the page's selection); `issue` commands take
   * `{ key }` and run once per selected issue.
   */
  appliesTo?: SelectionKind;
  /** Selection command for one item only. */
  single?: boolean;
  /**
   * An `issue` command that, with several selected, runs once for all of
   * them: `{ key, keys }` (`SelectionField`), its menu changing every one.
   */
  many?: boolean;
  /**
   * Palette label when the menu title reads wrong out of its menu. A
   * selection command may name its one issue with `{key}`; with several
   * selected, the catalog title stands instead.
   */
  title?: string;
  /** Other words it's found by ("fetch" for Refresh), never shown. */
  keywords?: string;
  /**
   * The command whose shortcut does the same for the shown issue, when this
   * one has none of its own (Open in tab: `issues.openInTab`'s ⌘T).
   */
  keysOf?: CommandId;
  /** One palette row per entry, each with fixed params (Go to › a page). */
  entries?: PaletteEntry<K>[];
}

/**
 * One of a command's rows. A command that acts on several kinds of thing
 * (`automation.new` for a rule, a skill, a playbook) gives each kind's row
 * its own `section` or `appliesTo`, over the command's.
 */
export interface PaletteEntry<K extends CommandId> {
  title: string;
  params: CommandParams<K>;
  section?: PaletteSection;
  appliesTo?: SelectionKind;
  single?: boolean;
  keywords?: string;
}

/** ⌘K: "Settings", then "Settings › <row>" for every row. */
const SETTINGS_ENTRIES: PaletteSpec<'settings.open'>['entries'] = [
  { title: 'Settings', params: undefined },
  ...SETTINGS.flatMap((section) =>
    section.groups.flatMap((group) =>
      group.rows.map((row) => ({
        title: `Settings › ${row.paletteLabel ?? row.label}`,
        params: { section: section.id, row: row.id },
      })),
    ),
  ),
];

export const COMMANDS: { [K in CommandId]: CommandSpec<K> } = {
  'app.openMainWindow': { host: 'main', title: 'Open Relay' },
  'app.openSetupWindow': { host: 'main', title: 'Connect to Jira…' },
  'setup.afterConnect': { host: 'main', title: 'Finish connecting' },
  'setup.run': {
    host: 'main',
    title: 'Run setup…',
    palette: {
      section: 'app',
      keywords: 'setup wizard onboarding',
    },
  },
  'setup.skip': { host: 'main', title: 'Skip' },
  'setup.complete': { host: 'main', title: 'Continue' },
  'repos.setCommitEmails': { host: 'main', title: 'Set commit emails' },
  'app.openExternal': { host: 'main', title: 'Open in browser' },
  'app.copyText': { host: 'main', title: 'Copy' },
  'app.setTheme': {
    host: 'main',
    title: 'Theme',
    palette: {
      section: 'app',
      entries: [
        { title: 'Theme › Match system', params: { theme: 'system' } },
        { title: 'Theme › Light', params: { theme: 'light' } },
        { title: 'Theme › Dark', params: { theme: 'dark' } },
      ],
    },
  },
  // The palette's own field has focus: `app: true` skips the text undo. Show
  // the `app.undo` store's labels and disable the rows when it says so.
  'app.undo': {
    host: 'main',
    title: 'Undo',
    palette: {
      section: 'app',
      entries: [{ title: 'Undo', params: { app: true } }],
    },
  },
  'app.toast': { host: 'main', title: 'Show message' },
  'app.dismissToast': { host: 'main', title: 'Close message' },
  'demo.seed': { host: 'main', title: 'Seed demo data' },
  'app.reportIssue': {
    host: 'main',
    title: 'Report an issue…',
    palette: { section: 'app', keywords: 'bug feedback github problem' },
  },
  'updates.check': {
    host: 'main',
    title: 'Check for updates…',
    palette: { section: 'app', keywords: 'upgrade version new release' },
  },
  'updates.download': {
    host: 'main',
    title: 'Download update',
    palette: { section: 'app', keywords: 'upgrade version new release' },
  },
  'updates.install': { host: 'main', title: 'Install update' },
  'updates.openReleaseNotes': {
    host: 'main',
    title: 'Release notes',
    palette: { section: 'app', keywords: 'changelog version what’s new' },
  },
  'app.redo': {
    host: 'main',
    title: 'Redo',
    palette: {
      section: 'app',
      entries: [{ title: 'Redo', params: { app: true } }],
    },
  },
  'app.wentOnline': { host: 'main', title: 'Back online' },

  'jira.signIn': { host: 'main', title: 'Connect' },
  'jira.reopenBrowser': { host: 'main', title: 'Open browser again' },
  'jira.cancelSignIn': { host: 'main', title: 'Cancel' },
  'jira.createToken': { host: 'main', title: 'Create API token…' },
  'jira.enterToken': { host: 'main', title: 'Enter API token…' },
  'jira.connectWithToken': { host: 'main', title: 'Connect' },
  'jira.backToStart': { host: 'main', title: 'Back' },
  'jira.reconnect': { host: 'main', title: 'Reconnect to Jira…' },
  'jira.disconnect': { host: 'main', title: 'Disconnect from Jira' },
  'accounts.switchTo': { host: 'main', title: 'Switch account' },
  'accounts.cancelSwitch': { host: 'main', title: 'Cancel switching account' },
  'outbox.sendNow': { host: 'main', title: 'Send waiting changes now' },
  'accounts.removeShown': { host: 'main', title: 'Remove account data' },
  'accounts.add': {
    host: 'main',
    title: 'Add Jira account…',
    palette: {
      section: 'app',
      keywords: 'account workspace site sign in another switch',
    },
  },

  'issues.openInBrowser': {
    host: 'main',
    title: 'Open in browser',
    palette: { appliesTo: 'issue', title: 'Open {key} in browser' },
  },
  'issues.open': {
    host: 'window',
    title: 'Open',
    palette: { appliesTo: 'issue', single: true, title: 'Open' },
  },
  'issues.peek': {
    host: 'window',
    title: 'Peek',
    palette: { appliesTo: 'issue', single: true, title: 'Peek' },
  },
  'tabs.open': { host: 'main', title: 'Open in tab' },
  'tabs.navigate': { host: 'main', title: 'Show page in tab' },
  'tabs.step': { host: 'main', title: 'Step tab history' },
  'tabs.visit': { host: 'main', title: 'Record viewed page' },
  'tabs.close': {
    host: 'main',
    title: 'Close tab',
    palette: { section: 'tabs' },
  },
  'tabs.closeOthers': {
    host: 'main',
    title: 'Close other tabs',
    palette: { section: 'tabs' },
  },
  'tabs.closeAll': {
    host: 'main',
    title: 'Close all tabs',
    palette: { section: 'tabs' },
  },
  'tabs.setPinned': { host: 'main', title: 'Pin' },
  'tabs.move': { host: 'main', title: 'Move tab' },
  'tabs.reopen': {
    host: 'main',
    title: 'Reopen closed tab',
    palette: { section: 'tabs' },
  },
  'tabs.new': {
    host: 'window',
    title: 'New tab',
    palette: { section: 'tabs' },
  },
  'tabs.show': { host: 'window', title: 'Show tab' },
  'window.close': { host: 'main', title: 'Close window' },
  'tabs.next': {
    host: 'window',
    title: 'Next tab',
    palette: { section: 'tabs' },
  },
  'tabs.previous': {
    host: 'window',
    title: 'Previous tab',
    palette: { section: 'tabs' },
  },
  'issues.openInTab': {
    host: 'window',
    title: 'Open in new tab',
    palette: { section: 'tabs', title: 'Open issue in new tab' },
  },
  'tabs.togglePin': {
    host: 'window',
    title: 'Pin/unpin tab',
    palette: { section: 'tabs' },
  },
  'nav.recent': {
    host: 'window',
    title: 'Recently viewed',
    palette: { section: 'go' },
  },
  'issues.openWebLinks': {
    host: 'window',
    title: 'Open web links in browser',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Open web links of {key} in browser',
    },
  },
  'issues.addWebLink': {
    host: 'window',
    title: 'Add web link…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Add web link to {key}…',
    },
  },
  'issues.removeWebLink': { host: 'main', title: 'Remove web link' },
  'view.quickOpen': {
    host: 'window',
    title: 'Go to issue…',
    palette: { section: 'go' },
  },
  'app.showFinder': { host: 'main', title: 'Search from anywhere' },
  'issues.copyKey': {
    host: 'main',
    title: 'Copy key',
    palette: { appliesTo: 'issue', single: true, title: 'Copy {key}' },
  },
  'issues.copyLink': {
    host: 'main',
    title: 'Copy link',
    palette: { appliesTo: 'issue', single: true, title: 'Copy link to {key}' },
  },
  'issues.jqlSearch': { host: 'main', title: 'Search Jira with JQL' },
  'issues.lookup': { host: 'main', title: 'Look up issue in Jira' },
  'sync.refreshAll': {
    host: 'main',
    title: 'Refresh all from Jira',
    palette: {
      section: 'app',
      title: 'Refresh all lists and projects from Jira',
      keywords: 'fetch sync reload all',
    },
  },
  'view.refresh': {
    host: 'window',
    title: 'Refresh',
    palette: {
      section: 'view',
      title: 'Refresh what’s shown from Jira',
      keywords: 'fetch sync reload',
    },
  },
  'assistant.testConnection': { host: 'main', title: 'Test model connection' },
  'assistant.setApiKey': { host: 'main', title: 'Set model API key' },
  'assistant.warmUp': { host: 'main', title: 'Load the model' },
  'assistant.downloadModel': {
    host: 'main',
    title: 'Download built-in model',
    palette: {
      section: 'assistant',
      keywords: 'gemma local offline llm resume',
    },
  },
  'assistant.pauseModelDownload': {
    host: 'main',
    title: 'Pause built-in model download',
    palette: { section: 'assistant', keywords: 'gemma local offline llm' },
  },
  'assistant.removeModel': {
    host: 'main',
    title: 'Remove built-in model',
    palette: {
      section: 'assistant',
      keywords: 'gemma local offline llm delete disk space',
    },
  },
  'calendar.setFeedUrl': { host: 'main', title: 'Set calendar feed' },
  'calendar.refreshFeed': {
    host: 'main',
    title: 'Refresh calendar feed',
    palette: {
      section: 'calendar',
      keywords: 'ics ical out of office days off holiday vacation',
    },
  },
  'assistant.addRepository': {
    host: 'main',
    title: 'Add repository…',
    palette: { section: 'assistant', keywords: 'code folder link git' },
  },
  'assistant.updateRepository': { host: 'main', title: 'Change repository' },
  'assistant.pickRepositoryFolder': {
    host: 'main',
    title: 'Change repository folder…',
  },
  'assistant.removeRepository': { host: 'main', title: 'Remove repository' },
  'assistant.repositoryStatus': { host: 'main', title: 'Check repositories' },
  'skills.export': {
    host: 'main',
    title: 'Export skills…',
    palette: { section: 'skills', keywords: 'save file json' },
  },
  'skills.readImport': { host: 'main', title: 'Read skills file' },
  'skills.restoreDefaults': {
    host: 'window',
    title: 'Restore default skills',
    palette: { section: 'skills', keywords: 'reset built-in' },
  },
  'skills.startClean': {
    host: 'window',
    title: 'Start clean (remove default skills)…',
    palette: { section: 'skills', keywords: 'reset built-in empty' },
  },
  'assistant.startChat': { host: 'main', title: 'Start chat' },
  'assistant.send': { host: 'main', title: 'Ask the Assistant' },
  'assistant.runSkill': { host: 'main', title: 'Run skill' },
  'assistant.stop': { host: 'main', title: 'Stop Assistant' },
  'assistant.regenerate': { host: 'main', title: 'Regenerate' },
  'assistant.applyReplyDraft': { host: 'main', title: 'Apply reply draft' },
  'assistant.postAnswer': { host: 'main', title: 'Post answer as comment' },
  'assistant.answerRepoQuestion': { host: 'main', title: 'Use repository' },
  'assistant.answerWithoutCode': {
    host: 'main',
    title: 'Answer without code',
  },
  'assistant.skipRepoQuestion': { host: 'main', title: 'Skip repository' },
  'assistant.retryRepoQuestion': {
    host: 'main',
    title: 'Look for the change again',
  },
  'assistant.linkRepoForQuestion': {
    host: 'main',
    title: 'Link a folder…',
  },
  'assistant.changeRepoAnswer': {
    host: 'main',
    title: 'Change repository',
  },
  'assistant.answerTargetQuestion': { host: 'main', title: 'Use issue' },
  'assistant.changeTargetAnswer': { host: 'main', title: 'Change issue' },
  'issues.runSkill': { host: 'window', title: 'Run skill' },
  'issues.askAssistant': {
    host: 'window',
    title: 'Ask the Assistant…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Ask the Assistant about {key}…',
      keywords: 'assistant ai skill draft',
    },
  },
  'agents.open': { host: 'main', title: 'Open in another app' },
  'agents.logHandoff': { host: 'main', title: 'Note a handoff' },
  'issues.openInAgent': {
    host: 'window',
    title: 'Open in default app',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Open {key} in my default AI app',
      keywords: 'claude codex chatgpt ai agent deeplink',
    },
  },
  'assistant.applyReplyDraftSelected': {
    host: 'window',
    title: 'Apply reply draft',
    palette: {
      section: 'assistant',
      title: 'Post or save the reply draft',
      keywords: 'assistant ai comment field send',
    },
  },
  'assistant.editReplyDraftSelected': {
    host: 'window',
    title: 'Edit reply draft',
    palette: {
      section: 'assistant',
      title: 'Edit the reply draft',
      keywords: 'assistant ai change',
    },
  },
  'assistant.discardReplyDraftSelected': {
    host: 'window',
    title: 'Discard reply draft',
    palette: {
      section: 'assistant',
      title: 'Discard the reply draft',
      keywords: 'assistant ai drop reject',
    },
  },
  'assistant.regenerateSelected': {
    host: 'window',
    title: 'Regenerate',
    palette: {
      section: 'assistant',
      title: 'Regenerate the Assistant’s answer',
      keywords: 'assistant ai again retry',
    },
  },
  'assistant.stopSelected': {
    host: 'window',
    title: 'Stop Assistant',
    palette: {
      section: 'assistant',
      title: 'Stop the Assistant',
      keywords: 'assistant ai cancel',
    },
  },
  'assistant.addAsComment': {
    host: 'window',
    title: 'Add as comment',
    palette: {
      section: 'assistant',
      title: 'Add the Assistant’s answer as a comment',
      keywords: 'assistant ai post jira reply',
    },
  },
  'assistant.find': {
    host: 'window',
    title: 'Search chats',
    palette: {
      section: 'assistant',
      keywords: 'assistant find filter conversations',
    },
  },
  'assistant.toggleHistory': {
    host: 'window',
    title: 'Show/hide chat list',
    palette: {
      section: 'view',
      keywords: 'assistant history chats conversations list column hide show',
    },
  },
  'assistant.deleteChat': {
    host: 'window',
    title: 'Delete chat',
    palette: {
      section: 'assistant',
      keywords: 'remove assistant conversation',
    },
  },
  'automation.new': {
    host: 'window',
    title: 'New',
    palette: {
      keywords: 'automation',
      entries: [
        { title: 'New rule', params: { kind: 'rule' }, section: 'rules' },
        {
          title: 'New playbook',
          params: { kind: 'playbook' },
          section: 'playbooks',
        },
        { title: 'New skill', params: { kind: 'skill' }, section: 'skills' },
      ],
    },
  },
  'automation.edit': { host: 'window', title: 'Edit' },
  'automation.duplicate': {
    host: 'window',
    title: 'Duplicate',
    palette: {
      single: true,
      keywords: 'copy',
      entries: [
        {
          title: 'Duplicate rule',
          params: { kind: 'rule' },
          appliesTo: 'rule',
        },
        {
          title: 'Duplicate playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Duplicate skill',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
  },
  'automation.delete': {
    host: 'window',
    title: 'Delete',
    palette: {
      keywords: 'remove',
      entries: [
        { title: 'Delete rule', params: { kind: 'rule' }, appliesTo: 'rule' },
        {
          title: 'Delete playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Delete skill',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
  },
  'automation.save': {
    host: 'window',
    title: 'Save',
    palette: {
      single: true,
      entries: [
        { title: 'Save rule', params: { kind: 'rule' }, appliesTo: 'rule' },
        {
          title: 'Save playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        { title: 'Save skill', params: { kind: 'skill' }, appliesTo: 'skill' },
      ],
    },
  },
  'automation.restore': {
    host: 'window',
    title: 'Restore saved',
    palette: {
      single: true,
      keywords: 'revert discard undo',
      entries: [
        {
          title: 'Restore saved rule',
          params: { kind: 'rule' },
          appliesTo: 'rule',
        },
        {
          title: 'Restore saved playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Restore saved skill',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
  },
  'automation.exportSelected': {
    host: 'window',
    title: 'Export…',
    palette: {
      single: true,
      keywords: 'save file json',
      entries: [
        {
          title: 'Export this rule…',
          params: { kind: 'rule' },
          appliesTo: 'rule',
        },
        {
          title: 'Export this playbook…',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Export this skill…',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
  },
  'automation.import': {
    host: 'window',
    title: 'Import…',
    palette: {
      keywords: 'load file json',
      entries: [
        { title: 'Import rules…', params: { kind: 'rule' }, section: 'rules' },
        {
          title: 'Import playbooks…',
          params: { kind: 'playbook' },
          section: 'playbooks',
        },
        {
          title: 'Import skills…',
          params: { kind: 'skill' },
          section: 'skills',
        },
      ],
    },
  },
  'assistant.open': {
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
  },
  'assistant.new': {
    host: 'window',
    title: 'New chat',
    palette: {
      section: 'assistant',
      title: 'New Assistant chat',
      keywords: 'assistant ai chat conversation fresh general ask',
    },
  },
  'assistant.minimize': {
    host: 'window',
    title: 'Minimize Assistant',
    palette: {
      section: 'view',
      title: 'Minimize the Assistant',
      keywords: 'assistant ai chat minimize fold tab status bar',
    },
  },
  'assistant.close': {
    host: 'window',
    title: 'Close Assistant',
    palette: {
      section: 'view',
      title: 'Close the Assistant',
      keywords: 'assistant ai chat hide dismiss',
    },
  },
  'assistant.dropContext': {
    host: 'window',
    title: 'Remove context',
    palette: {
      section: 'assistant',
      title: 'Remove the new chat’s context',
      keywords: 'assistant ai chat context issue clear remove x',
    },
  },
  'assistant.history': {
    host: 'window',
    title: 'Chat history…',
    palette: {
      section: 'assistant',
      title: 'Assistant chats…',
      keywords: 'assistant ai history conversations',
    },
  },
  'assistant.deleteFloatChat': {
    host: 'window',
    title: 'Delete chat',
    palette: {
      section: 'assistant',
      title: 'Delete the Assistant chat',
      keywords: 'remove assistant conversation',
    },
  },
  'quickActions.edit': {
    host: 'window',
    title: 'Edit quick actions…',
    palette: {
      section: 'assistant',
      keywords: 'assistant skills quick actions order menu',
    },
  },
  'assistant.skills': {
    host: 'window',
    title: 'Skills…',
    palette: {
      section: 'assistant',
      title: 'Run a skill in this chat…',
      keywords: 'assistant ai skill quick action prompt',
    },
  },
  'assistant.openChatInAgent': {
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
  },
  'assistant.addToQuestion': {
    host: 'window',
    title: 'Add to question…',
    palette: {
      section: 'assistant',
      title: 'Add a skill, person or issue to my question…',
      keywords: 'assistant ai ask slash mention tag skill person issue',
    },
  },
  'assistant.editQuestion': {
    host: 'window',
    title: 'Edit question',
    palette: {
      section: 'assistant',
      title: 'Edit my last question to the Assistant',
      keywords: 'assistant ai ask again change rephrase',
    },
  },
  'assistant.generateField': { host: 'main', title: 'Generate field' },
  'issues.generateField': {
    host: 'window',
    title: 'Generate with Assistant',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Generate the description of {key} with the Assistant',
      keywords:
        'assistant ai write draft description testing release instructions',
    },
  },
  'issues.acceptSuggestion': {
    host: 'window',
    title: 'Accept suggestion',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Accept the Assistant’s suggestion for {key}',
      keywords: 'assistant ai save field write jira',
    },
  },
  'issues.editSuggestion': {
    host: 'window',
    title: 'Edit suggestion first',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Edit the Assistant’s suggestion for {key}',
      keywords: 'assistant ai change field',
    },
  },
  'issues.discardSuggestion': {
    host: 'window',
    title: 'Discard suggestion',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Discard the Assistant’s suggestion for {key}',
      keywords: 'assistant ai drop reject field',
    },
  },
  'issues.showSuggestion': {
    host: 'window',
    title: 'Show in issue',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Show the Assistant’s suggestion for {key}',
      keywords: 'assistant ai field',
    },
  },
  'issues.refresh': {
    host: 'main',
    title: 'Refresh issues from Jira',
    palette: {
      appliesTo: 'issue',
      title: 'Refresh issue {key} from Jira',
      keywords: 'fetch sync reload',
    },
  },
  'issues.comment': {
    host: 'window',
    title: 'Comment',
    palette: { appliesTo: 'issue', single: true, title: 'Comment on {key}' },
  },
  'issues.moveWithFields': { host: 'window', title: 'Move…' },
  'issues.changeStatus': {
    host: 'window',
    title: 'Change status…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change status of {key}…',
      keywords: 'transition move',
    },
  },
  'issues.moveToColumn': {
    host: 'window',
    title: 'Move to column',
    palette: {
      appliesTo: 'issue',
      single: true,
      keywords: 'board status transition left right',
      // The selection's key goes in each entry's place.
      entries: [
        {
          title: 'Move {key} to the next column',
          params: { key: '', step: 1 },
        },
        {
          title: 'Move {key} to the previous column',
          params: { key: '', step: -1 },
        },
      ],
    },
  },
  'people.search': { host: 'main', title: 'Find people' },
  'tabs.renameIssue': { host: 'main', title: 'Rename issue tab' },
  'tabs.forget': { host: 'main', title: 'Forget issue tabs' },
  'issues.createOptions': { host: 'main', title: 'New issue options' },
  'issues.newDraftKey': { host: 'main', title: 'New issue draft key' },
  'issues.sprintChoices': { host: 'main', title: 'Sprint choices' },
  'issues.priorities': { host: 'main', title: 'Priorities' },
  'issues.transitions': { host: 'main', title: 'Status choices' },
  'issues.moveAsks': { host: 'main', title: 'Move requirements' },
  'actions.run': { host: 'main', title: 'Run an action' },
  'issues.move': { host: 'main', title: 'Move issue' },
  'issues.routes': { host: 'main', title: 'Status routes' },
  'playbooks.plan': { host: 'main', title: 'Plan playbook' },
  'playbooks.run': { host: 'main', title: 'Run playbook' },
  'nav.playbooks': {
    host: 'window',
    title: 'Playbooks',
    palette: {
      section: 'go',
      keywords: 'automation playbook steps workflow start work',
    },
  },
  'playbooks.export': {
    host: 'main',
    title: 'Export playbooks…',
    palette: { section: 'playbooks', keywords: 'save file json' },
  },
  'playbooks.readImport': { host: 'main', title: 'Read playbooks file' },
  'playbooks.setTrigger': { host: 'main', title: 'Set playbook trigger' },
  'playbooks.toggleBranchTrigger': {
    host: 'window',
    title: 'Offer on a new branch',
    palette: {
      appliesTo: 'playbook',
      single: true,
      keywords: 'trigger git branch start',
    },
  },
  'playbooks.toggleMergeTrigger': {
    host: 'window',
    title: 'Offer on a merge',
    palette: {
      appliesTo: 'playbook',
      single: true,
      keywords: 'trigger git branch merged review',
    },
  },
  'git.rescan': {
    host: 'main',
    title: 'Check repositories now',
    palette: { section: 'app', keywords: 'git branches merged refresh' },
  },
  'issues.copyBranchName': {
    host: 'main',
    title: 'Copy branch name',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Copy branch name for {key}',
    },
  },
  'playbooks.open': { host: 'window', title: 'Run playbook…' },
  'playbooks.pick': {
    host: 'window',
    title: 'Run a playbook…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Run a playbook on {key}…',
    },
  },
  'rules.approveAsk': { host: 'main', title: 'Approve the rule’s change' },
  'rules.dismissAsk': { host: 'main', title: 'Dismiss the rule’s change' },
  'changes.propose': { host: 'main', title: 'Propose changes' },
  'changes.apply': { host: 'main', title: 'Apply changes' },
  'changes.dismiss': { host: 'main', title: 'Dismiss changes' },
  'changes.review': {
    host: 'window',
    title: 'Review proposed changes',
    palette: {
      section: 'app',
      keywords:
        'change set changes proposal apply dismiss to review mcp request approve deny approval',
    },
  },
  'issues.versionChoices': { host: 'main', title: 'Fix version choices' },
  'issues.create': {
    host: 'window',
    title: 'New issue…',
    palette: { section: 'app', keywords: 'create add ticket task story bug' },
  },
  'comments.reply': {
    host: 'window',
    title: 'Reply to comment',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Reply to the last comment on {key}',
      keywords: 'answer respond mention',
    },
  },
  'comments.edit': { host: 'window', title: 'Edit comment' },
  'comments.delete': { host: 'main', title: 'Delete comment' },
  'issues.rename': {
    host: 'window',
    title: 'Rename…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Rename {key}…',
      keywords: 'title summary',
    },
  },
  'issues.editDescription': {
    host: 'window',
    title: 'Edit description',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Edit description of {key}',
    },
  },
  'issues.editField': { host: 'window', title: 'Edit field' },
  'issues.changePriority': {
    host: 'window',
    title: 'Change priority…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change priority of {key}…',
    },
  },
  'issues.changeEpic': {
    host: 'window',
    title: 'Change epic…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change epic of {key}…',
      keywords: 'parent move',
    },
  },
  'issues.addRelation': {
    host: 'window',
    title: 'Link to issue…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Link {key} to an issue…',
      keywords: 'relates blocks related dependency duplicate',
    },
  },
  'issues.addBlocker': {
    host: 'window',
    title: 'Blocked by…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Mark {key} as blocked by…',
      keywords: 'blocker blocks dependency depends link',
    },
  },
  'issues.removeRelation': { host: 'main', title: 'Remove link' },
  'issues.linkMention': { host: 'main', title: 'Link mentioning issue' },
  'issues.linkMentions': {
    host: 'window',
    title: 'Link an issue that mentions it…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Link an issue that mentions {key}…',
      keywords: 'backlinks mentioned unlinked mentions relates',
    },
  },
  'comments.attachFile': {
    host: 'window',
    title: 'Add file to comment…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Add a file to my comment on {key}…',
      keywords: 'upload attachment image screenshot document',
    },
  },
  'issues.attachFile': {
    host: 'window',
    title: 'Attach file…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Attach a file to {key}…',
      keywords: 'upload attachment image screenshot document',
    },
  },
  'issues.deleteAttachment': { host: 'main', title: 'Remove file' },
  'issues.changeSprint': {
    host: 'window',
    title: 'Change sprint…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Move {key} to a sprint…',
      keywords: 'sprint backlog iteration',
    },
  },
  'issues.changeFixVersions': {
    host: 'window',
    title: 'Change fix version…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change fix version of {key}…',
      keywords: 'release version',
    },
  },
  'issues.changeReporter': {
    host: 'window',
    title: 'Change reporter…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change reporter of {key}…',
      keywords: 'person creator',
    },
  },
  'issues.changePoints': {
    host: 'window',
    title: 'Change points…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change story points of {key}…',
      keywords: 'estimate size story points',
    },
  },
  'issues.changeLabels': {
    host: 'window',
    title: 'Change labels…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change labels of {key}…',
      keywords: 'tag label',
    },
  },
  'issues.changeDueDate': {
    host: 'window',
    title: 'Change due date…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change due date of {key}…',
      keywords: 'deadline target day',
    },
  },
  'issues.dueDateEarlier': {
    host: 'main',
    title: 'Due a day earlier',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          appliesTo: 'issue',
          single: true,
          title: 'Move due date of {key} a day earlier',
          keywords: 'deadline calendar back',
        }
      : undefined,
  },
  'issues.dueDateLater': {
    host: 'main',
    title: 'Due a day later',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          appliesTo: 'issue',
          single: true,
          title: 'Move due date of {key} a day later',
          keywords: 'deadline calendar postpone',
        }
      : undefined,
  },
  'issues.changeStartDate': {
    host: 'window',
    title: 'Change start date…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change start date of {key}…',
      keywords: 'begin day',
    },
  },
  'issues.showFields': {
    host: 'window',
    title: 'More fields…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Show all fields of {key}…',
      keywords: 'details reporter type sprint version points labels due start',
    },
  },
  'outbox.keepMine': { host: 'main', title: 'Keep mine' },
  'timesheet.generate': {
    host: 'window',
    title: 'Create timesheet drafts',
    palette: {
      section: 'calendar',
      keywords: 'worklogs fill month activity auto timers generate drafts',
      entries: [
        { title: 'Create timesheet drafts › This month', params: undefined },
        {
          title: 'Create timesheet drafts › Last month',
          params: { month: 'last' },
        },
      ],
    },
  },
  'worklogs.log': {
    host: 'window',
    title: 'Log time…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Log time on {key}…',
      keywords: 'worklog timesheet hours',
    },
  },
  'worklogs.edit': { host: 'window', title: 'Edit worklog…' },
  'timesheet.editDraft': { host: 'window', title: 'Edit timesheet draft…' },
  'timesheet.draftSignals': {
    host: 'window',
    title: 'Show the timesheet draft’s signals',
    palette: { section: 'calendar', keywords: 'why reason commits timesheet' },
  },
  'timesheet.draftsMenu': {
    host: 'window',
    title: 'Timesheet drafts…',
    palette: {
      section: 'calendar',
      keywords: 'timesheet generate accept discard',
    },
  },
  'timesheet.toggleAutoFit': {
    host: 'main',
    title: 'Auto-fit timesheet drafts',
    palette: {
      section: 'calendar',
      title: 'Turn auto-fit timesheet drafts on/off',
      keywords: 'timesheet resize fill gap day pinned',
    },
  },
  'timesheet.acceptDrafts': { host: 'main', title: 'Accept timesheet drafts' },
  'timesheet.acceptDraftsSelected': {
    host: 'window',
    title: 'Accept timesheet drafts',
    palette: { section: 'calendar', keywords: 'log worklog timesheet' },
  },
  'timesheet.discardDrafts': {
    host: 'main',
    title: 'Discard timesheet drafts',
  },
  'timesheet.discardDraftsSelected': {
    host: 'window',
    title: 'Discard timesheet drafts',
    palette: { section: 'calendar', keysOf: 'worklogs.delete' },
  },
  'timesheet.pinDrafts': { host: 'main', title: 'Pin timesheet drafts' },
  'timesheet.pinDraftsSelected': {
    host: 'window',
    title: 'Pin timesheet drafts',
    palette: {
      section: 'calendar',
      keywords: 'timesheet keep lock auto-fit generate',
    },
  },
  'timesheet.unpinDrafts': { host: 'main', title: 'Unpin timesheet drafts' },
  'timesheet.unpinDraftsSelected': {
    host: 'window',
    title: 'Unpin timesheet drafts',
    palette: {
      section: 'calendar',
      keywords: 'timesheet release unlock auto-fit generate',
    },
  },
  'timesheet.acceptAllDrafts': {
    host: 'window',
    title: 'Accept all timesheet drafts in view',
    palette: { section: 'calendar', keywords: 'log worklogs timesheet' },
  },
  'timesheet.discardAllDrafts': {
    host: 'window',
    title: 'Discard all timesheet drafts in view',
    palette: { section: 'calendar' },
  },
  'worklogs.delete': { host: 'main', title: 'Delete worklog' },
  'worklogs.move': { host: 'main', title: 'Move worklog' },
  'worklogs.resize': { host: 'main', title: 'Resize worklog' },
  'issues.changeAssignee': {
    host: 'window',
    title: 'Change assignee…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change assignee of {key}…',
    },
  },
  'timers.start': {
    host: 'main',
    title: 'Start timer',
    palette: { appliesTo: 'issue', title: 'Start timer on {key}' },
  },
  'timers.switch': {
    host: 'main',
    title: 'Stop other timers',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Stop other timers, keep {key} running',
    },
  },
  'timers.stop': {
    host: 'main',
    title: 'Stop timer',
    palette: { appliesTo: 'issue', title: 'Stop timer on {key}' },
  },
  'timers.stopAll': {
    host: 'main',
    title: 'Stop all timers',
    palette: { section: 'timers' },
  },
  'timers.adjust': { host: 'main', title: 'Adjust timer' },
  'timers.addTime': {
    host: 'window',
    title: 'Add timer time…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Add timer time on {key}…',
    },
  },
  'timers.show': {
    host: 'window',
    title: 'Show timer in Timesheet',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Show the timer of {key} in Timesheet',
    },
  },
  'timers.hide': { host: 'main', title: 'Remove from timers' },
  'timers.add': { host: 'main', title: 'Add timer time' },
  'issues.assignToMe': {
    host: 'main',
    title: 'Assign to me',
    palette: { appliesTo: 'issue', title: 'Assign {key} to me' },
  },
  'issues.unassign': {
    host: 'main',
    title: 'Unassign',
    palette: { appliesTo: 'issue', title: 'Unassign {key}' },
  },
  'issues.publishDraft': { host: 'main', title: 'Publish issue draft' },
  'issues.publishDraftAndOpen': {
    host: 'window',
    title: 'Publish issue draft',
    palette: {
      appliesTo: 'issue',
      keywords: 'draft send create jira submit',
    },
  },
  'issues.discardDraft': {
    host: 'main',
    title: 'Discard issue draft',
    palette: { appliesTo: 'issue', keywords: 'draft delete remove' },
  },
  'issues.publishDrafts': { host: 'main', title: 'Publish issue drafts' },
  'issues.discardDrafts': { host: 'main', title: 'Discard issue drafts' },
  'issues.assignMany': { host: 'main', title: 'Assign issues' },
  'issues.setFieldMany': { host: 'main', title: 'Change issues’ field' },
  'issues.editListMany': {
    host: 'main',
    title: 'Edit issues’ labels or fix versions',
  },
  'issues.moveMany': { host: 'main', title: 'Move issues' },
  'outbox.retry': { host: 'main', title: 'Retry' },
  'outbox.retryAll': {
    host: 'main',
    title: 'Send changes to Jira now',
    palette: { section: 'app', keywords: 'outbox retry push sync pending' },
  },
  'outbox.discard': { host: 'main', title: 'Discard change' },
  'outbox.showChanges': {
    host: 'window',
    title: 'Changes not in Jira…',
    palette: {
      section: 'app',
      keywords: 'outbox pending unsynced failed sync error',
    },
  },
  'sync.refresh': { host: 'main', title: 'Refresh from Jira' },
  'sync.retry': { host: 'main', title: 'Try again' },
  'sync.retryFailed': {
    host: 'main',
    title: 'Retry failed syncs',
    palette: {
      section: 'app',
      title: 'Retry failed syncs from Jira',
      keywords: 'sync failed error refresh',
    },
  },
  'sync.dismiss': { host: 'main', title: 'Dismiss sync error' },
  'sync.dismissAll': {
    host: 'main',
    title: 'Dismiss all',
    palette: {
      section: 'app',
      title: 'Dismiss failed syncs',
      keywords: 'sync failed error clear dismiss',
    },
  },
  'activity.openCommit': { host: 'main', title: 'Open commit in browser' },
  'activity.openBranch': { host: 'main', title: 'Open branch in browser' },
  'standup.show': {
    host: 'window',
    title: 'Show standup',
    palette: {
      section: 'calendar',
      keywords: 'standup daily notes yesterday today blockers activity',
    },
  },
  'activity.setView': {
    host: 'window',
    title: 'Activity view',
    palette: {
      section: 'view',
      keywords: 'activity standup daily notes yesterday today signals',
      entries: [
        { title: 'Activity view › Activity', params: { view: 'activity' } },
        { title: 'Activity view › Standup', params: { view: 'standup' } },
      ],
    },
  },
  'standup.signals': {
    host: 'window',
    title: 'Show the issue’s signals',
    palette: { section: 'calendar', keywords: 'standup why commits activity' },
  },
  'standup.copy': {
    host: 'main',
    title: 'Copy standup notes',
    palette: {
      section: 'calendar',
      keywords: 'standup daily notes yesterday today blockers clipboard',
    },
  },
  'activity.refresh': {
    host: 'main',
    title: 'Refresh activity',
    palette: {
      section: 'app',
      // By hand: past the cache, as the pages' own reads aren't.
      title: 'Refresh activity from Git and Jira',
      keywords: 'scan commits repositories heatmap',
    },
  },
  'issues.fetchEverything': {
    host: 'main',
    title: 'Fetch everything for offline',
    // Every phase, then each on its own.
    palette: {
      section: 'app',
      keywords: 'refresh sync download offline all',
      entries: [
        { title: 'Fetch for offline › Everything', params: undefined },
        { title: 'Fetch for offline › Epics', params: { phases: ['epics'] } },
        {
          title: 'Fetch for offline › Issues',
          params: { phases: ['details'] },
        },
        { title: 'Fetch for offline › Links', params: { phases: ['links'] } },
        { title: 'Fetch for offline › Images', params: { phases: ['images'] } },
        {
          title: 'Fetch for offline › Avatars',
          params: { phases: ['avatars'] },
        },
      ],
    },
  },
  'issues.cancelFetchEverything': {
    host: 'main',
    title: 'Stop fetching everything',
  },
  'issues.setDisplay': { host: 'main', title: 'View options' },
  'issues.resetDisplay': { host: 'main', title: 'Reset view options' },
  'issues.setDefaultDisplay': {
    host: 'main',
    title: 'Set view options as default',
  },
  'timesheet.setDisplay': { host: 'main', title: 'Timesheet view options' },
  'inbox.setDisplay': { host: 'main', title: 'Inbox view options' },
  'views.set': { host: 'main', title: 'Change view' },
  'views.toggleFold': { host: 'main', title: 'Fold group' },
  'search.open': {
    host: 'main',
    title: 'Search',
    palette: {
      section: 'go',
      keywords: 'find search page issues comments code commits docs decisions',
    },
  },
  'search.show': { host: 'window', title: 'Show search' },
  'search.clearHistory': {
    host: 'main',
    title: 'Clear search history',
    palette: { section: 'app', keywords: 'recent searches forget' },
  },
  'search.jira': { host: 'main', title: 'Search Jira' },
  'search.searchJiraShown': {
    host: 'window',
    title: 'Search Jira for this query',
    palette: { section: 'go', keywords: 'remote text not stored' },
  },

  'view.toggleSidebar': {
    host: 'window',
    title: 'Show/hide sidebar',
    palette: { section: 'view' },
  },
  'view.toggleSidebarClosed': {
    host: 'window',
    title: 'Close sidebar completely',
    palette: { section: 'view', keywords: 'hide sidebar rail open show' },
  },
  'sidebar.collapseAll': {
    host: 'window',
    title: 'Collapse all',
    palette: {
      section: 'view',
      title: 'Collapse all in sidebar',
      keywords: 'fold projects epics groups',
    },
  },
  'sidebar.expandAll': {
    host: 'window',
    title: 'Expand all',
    palette: {
      section: 'view',
      title: 'Expand all in sidebar',
      keywords: 'unfold projects epics groups',
    },
  },
  'view.toggleSidePanel': {
    host: 'window',
    title: 'Show/hide side panel',
    palette: { section: 'view' },
  },
  'view.togglePeek': {
    host: 'window',
    title: 'Show/hide peek',
    palette: {
      section: 'view',
      keywords: 'peek preview selected issue side panel',
    },
  },
  'view.focusSearch': { host: 'window', title: 'Search or run command' },
  'page.find': {
    host: 'window',
    title: 'Find…',
    palette: {
      section: 'view',
      title: 'Find in page',
      keywords: 'search text find in page highlight',
    },
  },
  'page.findNext': {
    host: 'window',
    title: 'Find next',
    palette: { section: 'view', keywords: 'search text find in page again' },
  },
  'page.findPrevious': {
    host: 'window',
    title: 'Find previous',
    palette: { section: 'view', keywords: 'search text find in page back' },
  },
  'page.closeFind': { host: 'window', title: 'Close find' },
  'nav.back': {
    host: 'window',
    title: 'Back',
    palette: { section: 'go' },
  },
  'nav.forward': {
    host: 'window',
    title: 'Forward',
    palette: { section: 'go' },
  },
  'nav.open': { host: 'window', title: 'Go to' },
  'nav.inbox': {
    host: 'window',
    title: 'Inbox',
    palette: { section: 'go' },
  },
  'nav.myWork': {
    host: 'window',
    title: 'My work',
    palette: { section: 'go' },
  },
  'nav.triage': {
    host: 'window',
    title: 'Triage',
    palette: {
      section: 'go',
      keywords: 'unassigned pick up new work backlog grabs',
    },
  },
  'nav.releases': {
    host: 'window',
    title: 'Releases',
    palette: {
      section: 'go',
      keywords: 'release fix version shipped deployed current next train',
    },
  },
  'nav.timesheet': {
    host: 'window',
    title: 'Timesheet',
    palette: { section: 'go' },
  },
  'nav.activity': {
    host: 'window',
    title: 'Activity',
    palette: { section: 'go', keywords: 'heatmap commits git signals' },
  },
  'nav.rules': {
    host: 'window',
    title: 'Rules',
    palette: { section: 'go', keywords: 'automation inbox' },
  },
  'nav.assistant': {
    host: 'window',
    title: 'Assistant',
    palette: { section: 'go', keywords: 'conversations ai chat' },
  },
  'nav.skills': {
    host: 'window',
    title: 'Skills',
    palette: { section: 'go', keywords: 'automation assistant prompts' },
  },
  'reads.stop': { host: 'main', title: 'Stop the data process' },
  'decisions.add': { host: 'main', title: 'Record decision' },
  'decisions.change': { host: 'main', title: 'Edit decision' },
  'decisions.delete': { host: 'main', title: 'Remove decision' },
  'decisions.record': {
    host: 'window',
    title: 'Record as decision…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Record a decision from {key}…',
      keywords: 'decision record why decided agreed log adr',
    },
  },
  'decisions.edit': { host: 'window', title: 'Edit decision…' },
  'issues.runOnSelected': { host: 'window', title: 'On the shown issue' },
  'nav.shown': { host: 'main', title: 'Page shown' },
  'nav.rememberSelection': { host: 'main', title: 'Remember selection' },
  'nav.revisit': { host: 'window', title: 'Go back to' },
  'view.showSidePanel': { host: 'window', title: 'Show side panel' },
  'list.toggleSelect': {
    host: 'window',
    title: 'Select/deselect',
    palette: { section: 'view', title: 'Select/deselect item' },
  },
  'list.clearSelection': {
    host: 'window',
    title: 'Deselect all',
    palette: { section: 'view', keywords: 'clear selection none unselect' },
  },
  'inbox.doneSelected': {
    host: 'window',
    title: 'Done',
    palette: { appliesTo: 'inboxItem' },
  },
  'inbox.dismissSelected': {
    host: 'window',
    title: 'Not mine',
    palette: { appliesTo: 'inboxItem' },
  },
  'inbox.snoozeSelected': {
    host: 'window',
    title: 'Snooze…',
    palette: { appliesTo: 'inboxItem' },
  },
  'inbox.snoozeSelectedUntil': { host: 'window', title: 'Snooze' },
  'rules.fromEvent': {
    host: 'window',
    title: 'Hide changes like this…',
    palette: { appliesTo: 'inboxItem', single: true },
  },
  'inbox.wake': { host: 'main', title: 'Bring back' },
  'inbox.done': { host: 'main', title: 'Done' },
  'inbox.dismiss': { host: 'main', title: 'Not mine' },
  'inbox.snooze': { host: 'main', title: 'Snooze' },
  'inbox.toggleRead': { host: 'main', title: 'Mark as read/unread' },
  'inbox.markUnreadFrom': { host: 'main', title: 'Mark as unread from here' },
  'inbox.reveal': { host: 'window', title: 'Show in Inbox' },
  'inbox.comment': {
    host: 'window',
    title: 'Comment',
    palette: { appliesTo: 'inboxItem', single: true, title: 'Comment' },
  },
  'inbox.toggleReadSelected': {
    host: 'window',
    title: 'Mark as read/unread',
    palette: { appliesTo: 'inboxItem' },
  },
  'inbox.markAllRead': {
    host: 'main',
    title: 'Mark all as read',
    palette: { section: 'inbox' },
  },
  'inbox.markAllUnread': {
    host: 'main',
    title: 'Mark all as unread',
    palette: { section: 'inbox' },
  },
  'inbox.clearRead': {
    host: 'main',
    title: 'Clear all read',
    palette: { section: 'inbox' },
  },
  'inbox.clearAll': {
    host: 'main',
    title: 'Clear all',
    palette: { section: 'inbox' },
  },
  'inbox.toggleSnoozed': {
    host: 'window',
    title: 'Show snoozed',
    palette: { section: 'inbox', title: 'Show/hide snoozed' },
  },
  'issues.showList': {
    host: 'window',
    title: 'As list',
    palette: { section: 'view', title: 'Show as list' },
  },
  'issues.showBoard': {
    host: 'window',
    title: 'As board',
    palette: { section: 'view', title: 'Show as board' },
  },
  'issues.showTimeline': {
    host: 'window',
    title: 'As timeline',
    palette: { section: 'view', title: 'Show as timeline' },
  },
  // The Calendar layout.
  'issues.showCalendar': {
    host: 'window',
    title: 'As calendar',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          section: 'view',
          title: 'Show as calendar',
          keywords: 'month week due date',
        }
      : undefined,
  },
  'issues.calendarBy': {
    host: 'window',
    title: 'Calendar by',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          section: 'view',
          entries: CALENDAR_BY.map(({ value, label }) => ({
            title: `Calendar by ${label}`,
            params: { by: value },
          })),
        }
      : undefined,
  },
  'issues.toggleCalendarEvents': {
    host: 'window',
    title: 'Calendar events',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          section: 'view',
          title: 'Show/hide calendar events',
          keywords: 'feed out of office day off',
        }
      : undefined,
  },
  'epics.choosePeople': {
    host: 'window',
    title: 'Filter by person…',
    palette: {
      section: 'view',
      title: 'Filter epic by person…',
      keywords: 'assignee people team who',
    },
  },
  'epics.onlyMine': {
    host: 'window',
    title: 'Only mine',
    palette: {
      section: 'view',
      title: 'Show only my issues in epic',
      keywords: 'filter assignee me',
    },
  },
  'issues.addFilter': {
    host: 'window',
    title: 'Filter issues…',
    palette: {
      section: 'view',
      keywords:
        'filter status type priority reporter blocked due updated worked on recently pull request',
    },
  },
  'issues.setFilter': { host: 'main', title: 'Filter issues' },
  'issues.toggleFilter': { host: 'main', title: 'Filter issues' },
  'issues.clearFilters': { host: 'main', title: 'Clear filters' },
  'issues.clearFiltersSelected': {
    host: 'window',
    title: 'Clear filters',
    palette: { section: 'view', keywords: 'filter reset show all' },
  },
  'epics.clearPeople': {
    host: 'window',
    title: 'Clear filter',
    palette: {
      section: 'view',
      title: 'Show everyone’s issues in epic',
      keywords: 'filter clear assignee people',
    },
  },
  'epics.togglePerson': { host: 'window', title: 'Filter by person' },
  'panel.showEvent': { host: 'window', title: 'Show in side panel' },
  'issues.toggleThreadOrder': {
    host: 'main',
    title: 'Reverse comments and activity order',
    palette: { section: 'view' },
  },
  'issues.toggleOwnWorklogs': {
    host: 'main',
    title: 'Show only my worklogs',
    palette: { section: 'view', keywords: 'everyone mine time logged' },
  },
  'view.toggleAlwaysShowTabs': {
    host: 'main',
    title: 'Always show tabs',
    palette: { section: 'view', keywords: 'tab strip bar one tab hide' },
  },
  'view.displayOptions': {
    host: 'window',
    title: 'View options…',
    palette: { section: 'view', keywords: 'display group order show' },
  },
  'timeline.zoomIn': {
    host: 'window',
    title: 'Zoom in on timeline',
    palette: { section: 'view' },
  },
  'timeline.zoomOut': {
    host: 'window',
    title: 'Zoom out on timeline',
    palette: { section: 'view' },
  },
  'timeline.zoomFit': {
    host: 'window',
    title: 'Fit timeline to width',
    palette: { section: 'view' },
  },
  'timeline.today': {
    host: 'window',
    title: 'Scroll timeline to today',
    palette: { section: 'view' },
  },
  'issues.toggleSortDirection': {
    host: 'window',
    title: 'Reverse sort order',
    palette: { section: 'view' },
  },
  'timesheet.previous': {
    host: 'window',
    title: 'Previous',
    palette: { section: 'calendar' },
  },
  'timesheet.next': {
    host: 'window',
    title: 'Next',
    palette: { section: 'calendar' },
  },
  'timesheet.today': {
    host: 'window',
    title: 'Today',
    palette: { section: 'calendar' },
  },
  'timesheet.showDay': {
    host: 'window',
    title: 'Day',
    palette: { section: 'calendar', title: 'Show day' },
  },
  'timesheet.showWeek': {
    host: 'window',
    title: 'Week',
    palette: { section: 'calendar', title: 'Show week' },
  },
  'timesheet.showMonth': {
    host: 'window',
    title: 'Month',
    palette: { section: 'calendar', title: 'Show month' },
  },

  'settings.open': {
    host: 'window',
    title: 'Settings…',
    palette: { section: 'app', title: 'Settings', entries: SETTINGS_ENTRIES },
  },
  'settings.close': { host: 'window', title: 'Close Settings' },
  'settings.set': { host: 'main', title: 'Change setting' },
  'settings.reset': { host: 'main', title: 'Reset all settings' },
  'settings.clearData': { host: 'main', title: 'Clear data' },
  'settings.removeAllData': {
    host: 'main',
    title: 'Sign out and remove all data',
  },
  'settings.showDatabase': { host: 'main', title: 'Show database file' },
  'settings.showLogs': { host: 'main', title: 'Show log files' },
  'attachments.openInJira': { host: 'main', title: 'Open attachment in Jira' },
  'attachments.copyImage': { host: 'main', title: 'Copy image' },
  'attachments.clearOld': {
    host: 'main',
    title: 'Clear attachments older than 7 days',
  },
  'attachments.clearLarge': {
    host: 'main',
    title: 'Clear attachments over 5 MB',
  },
  'attachments.clearAll': { host: 'main', title: 'Clear attachment cache' },
  'mcp.addClient': { host: 'main', title: 'Add MCP client' },
  'mcp.renameClient': { host: 'main', title: 'Rename MCP client' },
  'mcp.copyConfig': { host: 'main', title: 'Copy MCP config' },
  'mcp.revealToken': { host: 'main', title: 'Copy MCP token' },
  'mcp.regenerateToken': { host: 'main', title: 'Regenerate MCP token' },
  'mcp.removeClient': { host: 'main', title: 'Remove MCP client' },
  'browser.install': {
    host: 'main',
    title: 'Connect Chrome extension',
    palette: {
      section: 'app',
      keywords: 'browser chrome brave edge webmcp native host bridge',
    },
  },
  'browser.tabs': { host: 'main', title: 'List browser tabs' },
  'browser.pageTools': { host: 'main', title: 'Read a page’s tools' },
  'browser.pageCall': { host: 'main', title: 'Run a page’s tool' },
  'browser.waitForTools': { host: 'main', title: 'Wait for a page’s tools' },
  'browser.screenshot': { host: 'main', title: 'Screenshot a browser tab' },
  'browser.recordStart': { host: 'main', title: 'Record a browser tab' },
  'browser.recordStop': { host: 'main', title: 'Stop recording a browser tab' },
  'browser.videoStart': {
    host: 'main',
    title: 'Record a video of a browser tab',
  },
  'browser.videoStop': {
    host: 'main',
    title: 'Stop the video of a browser tab',
  },
  'browser.open': { host: 'main', title: 'Open a page in the browser' },
  'browser.back': { host: 'main', title: 'Go back in a browser tab' },
  'browser.allowSite': { host: 'main', title: 'Let assistants act on a site' },
  'browser.forgetSite': {
    host: 'main',
    title: 'Stop assistants acting on a site',
  },
  'browser.snapshot': { host: 'main', title: 'Read a browser page' },
  'browser.act': { host: 'main', title: 'Act on a browser page' },
  'browser.waitForUser': {
    host: 'main',
    title: 'Wait for me in a browser tab',
  },
  'browser.openCapture': { host: 'main', title: 'Open capture' },
  'browser.copyCapture': { host: 'main', title: 'Copy screenshot' },
  'browser.revealCapture': { host: 'main', title: 'Show screenshot file' },
  'plugins.run': { host: 'main', title: 'Run plugin command' },
  'plugins.setAccess': { host: 'main', title: 'Set plugin access' },
  'plugins.restart': { host: 'main', title: 'Restart plugin' },

  'rules.run': { host: 'main', title: 'Dry run rules' },
  'rules.saveImpact': { host: 'main', title: 'What saving changes' },
  'rules.check': { host: 'main', title: 'Check rule' },
  'rules.findStatus': { host: 'main', title: 'Find status' },
  'rules.draft': { host: 'main', title: 'Draft rule' },
  'rules.openDraft': { host: 'window', title: 'Edit rule draft' },
  'rules.forIssue': {
    host: 'window',
    title: 'Notify me when…',
    palette: { section: 'rules', keywords: 'rule status alert watch issue' },
  },
  'rules.export': {
    host: 'main',
    title: 'Export all rules…',
    palette: { section: 'rules' },
  },
  'rules.readImport': { host: 'main', title: 'Read rules file' },
  'rules.resort': {
    host: 'window',
    title: 'Re-check Inbox',
    palette: {
      section: 'rules',
      keywords: 'apply rules existing events resort',
    },
  },
  'rules.toggleRunAfterSync': {
    host: 'main',
    title: 'Run rules after sync',
    palette: {
      section: 'rules',
      keywords: 'sync schedule automatic on off',
    },
  },
  'rules.editTestingInstructions': {
    host: 'window',
    title: 'Testing instructions field…',
    palette: {
      section: 'rules',
      keywords: 'test template custom field condition',
    },
  },
  'rules.toggle': {
    host: 'window',
    title: 'Turn rule on/off',
    palette: { appliesTo: 'rule' },
  },

  // Error log (docs/data-layer.md › Error log)
  'nav.errors': {
    host: 'window',
    title: 'Errors',
    palette: {
      section: 'go',
      keywords: 'error log failed refused problems history',
    },
  },
  'errors.copy': { host: 'main', title: 'Copy error details' },
  'errors.clear': {
    host: 'main',
    title: 'Clear error log',
    palette: { section: 'app', keywords: 'errors empty delete' },
  },
  'errors.delete': { host: 'main', title: 'Delete errors' },
  'errors.markSeen': { host: 'main', title: 'Mark errors as seen' },
  'errors.openIssue': {
    host: 'window',
    title: 'Open issue',
    palette: { appliesTo: 'error', single: true },
  },
  'errors.retryChange': {
    host: 'window',
    title: 'Retry change',
    palette: { appliesTo: 'error', single: true, keywords: 'again send' },
  },
  'errors.discardChange': {
    host: 'window',
    title: 'Discard change',
    palette: { appliesTo: 'error', single: true, keywords: 'drop' },
  },
  'errors.restartPlugin': {
    host: 'window',
    title: 'Restart plugin',
    palette: { appliesTo: 'error', single: true },
  },
  'errors.copySelected': {
    host: 'window',
    title: 'Copy error details',
    palette: { appliesTo: 'error', single: true, keywords: 'report bug' },
  },
  'errors.deleteSelected': {
    host: 'window',
    title: 'Delete error',
    palette: { appliesTo: 'error', keywords: 'remove clear dismiss forget' },
  },
  'nav.captures': {
    host: 'window',
    title: 'Captures',
    palette: {
      section: 'go',
      keywords:
        'screenshots videos recordings network har media browser captured',
    },
  },
  'captures.openSelected': {
    host: 'window',
    title: 'Open capture',
    palette: { appliesTo: 'capture', single: true, keywords: 'play view' },
  },
  'captures.revealSelected': {
    host: 'window',
    title: 'Show capture file',
    palette: { appliesTo: 'capture', single: true, keywords: 'file folder' },
  },
  'captures.copySelected': {
    host: 'window',
    title: 'Copy screenshot',
    palette: { appliesTo: 'capture', single: true, keywords: 'clipboard' },
  },
  'captures.deleteSelected': {
    host: 'window',
    title: 'Delete capture',
    palette: { appliesTo: 'capture', keywords: 'remove trash' },
  },
  'captures.attach': { host: 'main', title: 'Attach capture to issue' },
  'captures.attachSelected': {
    host: 'window',
    title: 'Attach to issue…',
    palette: {
      appliesTo: 'capture',
      single: true,
      keywords: 'jira upload evidence file add',
    },
  },
  'captures.showFolder': {
    host: 'main',
    title: 'Show captures folder',
    palette: {
      section: 'app',
      keywords: 'screenshots videos har finder files',
    },
  },
  'handover.copy': {
    host: 'main',
    title: 'Copy handover',
    palette: {
      section: 'calendar',
      keywords: 'day off holiday vacation leave away waiting clipboard',
    },
  },
  // Offered while a project's page shows (its handler mounts there).
  'triage.accept': { host: 'main', title: 'Accept suggestion' },
  'triage.acceptAll': {
    host: 'main',
    title: 'Accept all suggestions',
    palette: {
      section: 'view',
      title: 'Accept all suggestions on Triage',
      keywords: 'triage suggested epic assignee',
    },
  },
  'triage.dismiss': { host: 'main', title: 'Dismiss suggestion' },
  'triage.acceptEpic': {
    host: 'main',
    title: 'Accept suggested epic',
    palette: {
      appliesTo: 'issue',
      title: 'Accept suggested epic of {key}',
      keywords: 'triage suggestion',
    },
  },
  'triage.acceptAssignee': {
    host: 'main',
    title: 'Accept suggested assignee',
    palette: {
      appliesTo: 'issue',
      title: 'Accept suggested assignee of {key}',
      keywords: 'triage suggestion owner',
    },
  },
  'triage.acceptSuggestions': {
    host: 'main',
    title: 'Accept suggestions',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Accept suggestions for {key}',
      keywords: 'triage suggested epic assignee',
    },
  },
  'triage.dismissSuggestions': {
    host: 'main',
    title: 'Dismiss suggestions',
    palette: {
      appliesTo: 'issue',
      title: 'Dismiss suggestions for {key}',
      keywords: 'triage suggested',
    },
  },
  'releases.moveToNext': { host: 'main', title: 'Move to next release' },
  'releases.add': { host: 'main', title: 'Add to release' },
  'releases.reopen': { host: 'main', title: 'Reopen' },
  'releases.copyNotes': { host: 'main', title: 'Copy release notes' },
  'releases.setNote': { host: 'main', title: 'Edit release note' },
  'releases.open': { host: 'window', title: 'Open release' },
  'releases.moveToNextSelected': {
    host: 'window',
    title: 'Move to next release',
    palette: {
      appliesTo: 'issue',
      many: true,
      keywords: 'release fix version postpone slip next later readiness',
    },
  },
  'releases.addSelected': {
    host: 'window',
    title: 'Add to this release',
    palette: {
      appliesTo: 'issue',
      many: true,
      keywords: 'release fix version tag include readiness',
    },
  },
  'releases.reopenSelected': {
    host: 'window',
    title: 'Reopen',
    palette: {
      appliesTo: 'issue',
      single: true,
      keywords: 'release reopen not merged undone back to work readiness',
    },
  },
  'releases.copyNotesSelected': {
    host: 'window',
    title: 'Copy release notes',
    palette: {
      section: 'view',
      keywords: 'release notes changelog copy markdown clipboard readiness',
    },
  },
};

export function isCommandId(value: unknown): value is CommandId {
  return typeof value === 'string' && Object.hasOwn(COMMANDS, value);
}

/**
 * Params typed code can't pair with their id, taken as the command's: from
 * IPC or a stored MCP request (only their shape checked, `isParams`), or a
 * palette row built from the catalog by id. Each handler checks its own
 * fields, so this is the one place they're taken on trust.
 */
export const paramsOfCommand = <K extends CommandId>(_id: K, params: unknown) =>
  params as CommandParams<K>;

/** Settings › Model's own: they set the Assistant up, so they always show. */
const ASSISTANT_SETUP = new Set<CommandId>([
  // ⌘J without a model opens Settings › Model to set one up.
  'assistant.open',
  'assistant.testConnection',
  'assistant.setApiKey',
  'assistant.downloadModel',
  'assistant.pauseModelDownload',
  'assistant.removeModel',
  'assistant.pickRepositoryFolder',
  'assistant.addRepository',
  'assistant.removeRepository',
  'assistant.updateRepository',
  'assistant.repositoryStatus',
]);

/** Ways in to the Assistant and skills that aren't named `assistant.*`. */
const ASSISTANT_ENTRIES = new Set<CommandId>([
  'nav.assistant',
  'nav.skills',
  'issues.askAssistant',
  'issues.generateField',
  'issues.runSkill',
  'issues.showSuggestion',
]);

/**
 * The Assistant's and skills' commands: until a model is set up
 * (`assistantSetUp`) no palette, menu, shortcut or click offers or runs
 * them, except Settings › Model's own (docs/assistant.md).
 */
export function needsAssistant(id: CommandId): boolean {
  if (ASSISTANT_SETUP.has(id)) return false;
  return (
    id.startsWith('assistant.') ||
    id.startsWith('skills.') ||
    ASSISTANT_ENTRIES.has(id)
  );
}
