// The window's Assistant chat (docs/assistant.md › Where it shows): one
// chat at two sizes, a panel floating over the page above the status bar,
// or the Assistant page. The status bar shows the Assistant's runs, not
// chats. A new chat (nothing asked yet) is about its context: what was
// opened on (`assistant.open { subject }`), else what the page shows,
// until its first question tags it. Decided here, pure, so every place
// draws the same chat the same way.

import type { IssueRef } from './data/models';
import {
  scopeLabel,
  type Conversation,
  type ConversationScope,
  type NewChatAbout,
} from './conversations';
import { issueKeyProject } from './issue-key';
import { RELEASE_PAGE, releaseKeyName, releasePage } from './pages';

/** One window's chat. */
export interface AssistantChatState {
  /** The floating panel shows; else it is folded away. */
  open: boolean;
  /** The conversation shown; null: a new chat, nothing asked yet. */
  conversationId: string | null;
  /**
   * What a new chat is about, pinned (✦, Open chat): an issue's or an
   * epic's key, `project:PAY`, `rule:id`; null: what the page shows.
   */
  newScope: string | null;
  /**
   * The context × took off the new chat: none shows while the page still
   * shows it; another selection, or ✦, brings one back.
   */
  dismissed: string | null;
}

export const CHAT_START: AssistantChatState = {
  open: false,
  conversationId: null,
  newScope: null,
  dismissed: null,
};

/** Shows a stored conversation (a run, a Chats pick, the page's chat coming back). */
export const showConversation = (
  state: AssistantChatState,
  conversationId: string,
): AssistantChatState => ({
  ...state,
  conversationId,
  newScope: null,
});

/** New chat: nothing asked yet, about `newScope` (none: the page's). */
export const newChat = (
  state: AssistantChatState,
  newScope: string | null = null,
): AssistantChatState => ({
  ...state,
  conversationId: null,
  newScope,
  dismissed: null,
});

/** Asked in: the conversation its first question made shows. */
export const chatStarted = showConversation;

/**
 * `assistant.open { subject }` on `key`: a new chat about it, its words
 * kept in its box; the chat shown before stays in Chats.
 */
export const chatAbout = (
  state: AssistantChatState,
  key: string | null,
): AssistantChatState => ({ ...newChat(state, key), open: true });

/**
 * The chat shown leaves the panel (deleted, closed): the panel closes and
 * the next ⌘J is a new chat.
 */
export function closeShown(
  state: AssistantChatState,
  conversationId: string,
): AssistantChatState {
  if (state.conversationId !== conversationId) return state;
  return { ...newChat(state), open: false };
}

/**
 * × on the chat shown: it leaves the panel (its status bar tab goes too:
 * `assistant.closeRun`); Chats keeps it.
 */
export function closeChatShown(state: AssistantChatState): AssistantChatState {
  const id = state.conversationId;
  if (!id) return { ...state, open: false };
  return closeShown(state, id);
}

/** How many closed runs are kept: the newest. */
export const CLOSED_RUNS_KEPT = 200;

/**
 * Chats whose status bar tab was closed with × (store
 * `assistant.closedRuns`, saved): no tab, whatever they wait on, until
 * shown again or a new answer starts in them. Chats still lists them.
 */
export function closeRun(
  closed: readonly string[],
  id: string,
): readonly string[] {
  return [...closed.filter((one) => one !== id), id].slice(-CLOSED_RUNS_KEPT);
}

/** These chats' tabs come back (shown again, a new answer started). */
export function openRuns(
  closed: readonly string[],
  ids: ReadonlySet<string>,
): readonly string[] {
  if (!closed.some((id) => ids.has(id))) return closed;
  return closed.filter((id) => !ids.has(id));
}

/**
 * What a new chat is about: what it was opened on, else what the page shows
 * (`pageKey`: an issue's or an epic's key, `project:PAY`, `rule:id`).
 */
export function chatContext(
  state: Pick<AssistantChatState, 'conversationId' | 'newScope' | 'dismissed'>,
  pageKey: string | null,
): string | null {
  if (state.conversationId !== null) return null;
  const key = state.newScope ?? pageKey;
  return key === state.dismissed ? null : key;
}

/**
 * × on a new chat's context (pinned or the page's): it asks about nothing
 * in particular, until the page shows something else than `pageKey` or ✦
 * pins a key.
 */
export const dropContext = (
  state: AssistantChatState,
  pageKey: string | null,
): AssistantChatState => ({ ...state, newScope: null, dismissed: pageKey });

// ── Scope ────────────────────────────────────────────────────────────────

/** The scope key a stored chat is about; null: a general one. */
export function chatScopeKey(
  conversation: Pick<Conversation, 'scope'>,
): string | null {
  const scope = conversation.scope;
  switch (scope?.kind) {
    case 'project':
      return `project:${scope.key}`;
    case 'rule':
      return `rule:${scope.id}`;
    case 'release':
      return releasePage(scope.name);
    default:
      return null;
  }
}

/** The scope key of what a new chat on the Assistant page is about. */
export function newChatScopeKey(about: NewChatAbout): string | null {
  return about.kind === 'project' ? `project:${about.key}` : null;
}

/** The general scope a key names: a project's, a rule's or a release's; none for issues. */
export function keyScope(key: string | null): ConversationScope | undefined {
  if (key?.startsWith('project:'))
    return { kind: 'project', key: key.slice(8) };
  if (key?.startsWith('rule:')) return { kind: 'rule', id: key.slice(5) };
  if (key?.startsWith(RELEASE_PAGE))
    return {
      kind: 'release',
      name: releaseKeyName(key.slice(RELEASE_PAGE.length)),
    };
  return undefined;
}

/** Several rows as one chat's context: `issues:PAY-1 PAY-4`. */
export const ISSUES_KEY = 'issues:';

/** The context key of several selected rows; one row's is its own key. */
export const issuesKey = (keys: readonly string[]): string | null =>
  keys.length === 0
    ? null
    : keys.length === 1
      ? keys[0]
      : ISSUES_KEY + keys.join(' ');

/** The issues a context key tags: an issue's or an epic's key, or several rows'; none for a scope. */
export function keyIssues(key: string | null): string[] {
  if (!key || keyScope(key)) return [];
  return key.startsWith(ISSUES_KEY)
    ? key.slice(ISSUES_KEY.length).split(' ').filter(Boolean)
    : [key];
}

/** The one issue (or epic) a context key is about; none for several or a scope. */
export const keyIssue = (key: string | null): string | undefined => {
  const keys = keyIssues(key);
  return keys.length === 1 && !key?.startsWith(ISSUES_KEY)
    ? keys[0]
    : undefined;
};

/**
 * A level of a chat's scope (`Relay app › ⚡ APP-23 › ✓ APP-30`): what its
 * title, its Chats menu's About group and its starters name.
 */
export interface TrailLevel {
  /** Its scope key. */
  key: string | null;
  kind:
    | 'project'
    | 'epic'
    | 'issue'
    | 'issues'
    | 'rule'
    | 'release'
    | 'general';
  /** Its name: a project's or an epic's, an issue's key. */
  label: string;
  /** An epic's key, when its name is the label (the step's tooltip). */
  hint?: string;
  /** Its key, shown instead of a name in a narrow chat (`NW`, `NW-100`). */
  short?: string;
  /** The chat's own level. */
  current: boolean;
}

/**
 * The chat's scope and the levels above it: an issue's project and epic,
 * an epic's project. A rule's chat and a general one have one level.
 */
export function chatTrail({
  key,
  isEpic,
  summary,
  epic,
  projectName,
  ruleName,
}: {
  key: string | null;
  /** The key is an epic's. */
  isEpic?: boolean;
  /** The key's issue's summary: an epic's name. */
  summary?: string;
  /** An issue's epic, when Relay holds it. */
  epic?: IssueRef;
  /** The project's name, from the projects the user can browse. */
  projectName?: (projectKey: string) => string | undefined;
  ruleName?: string;
}): TrailLevel[] {
  if (key === null) {
    // As its box says it: `Ask about your Jira work…`.
    return [
      { key: null, kind: 'general', label: 'Your Jira work', current: true },
    ];
  }
  if (key.startsWith('rule:')) {
    return [{ key, kind: 'rule', label: ruleName ?? 'Rule', current: true }];
  }
  const scope = keyScope(key);
  if (scope?.kind === 'release') {
    return [{ key, kind: 'release', label: scopeLabel(scope), current: true }];
  }
  if (key.startsWith(ISSUES_KEY)) {
    const keys = keyIssues(key);
    return [
      {
        key,
        kind: 'issues',
        label: scopeLabel({ kind: 'issues', keys }),
        current: true,
      },
    ];
  }
  const projectKey = key.startsWith('project:')
    ? key.slice(8)
    : issueKeyProject(key);
  const project: TrailLevel = {
    key: `project:${projectKey}`,
    kind: 'project',
    label: projectName?.(projectKey) ?? projectKey,
    short: projectKey,
    current: key.startsWith('project:'),
  };
  if (project.current) return [project];
  const epicLevel = (
    epicKey: string,
    name: string | undefined,
    current: boolean,
  ): TrailLevel => ({
    key: epicKey,
    kind: 'epic',
    label: name || epicKey,
    ...(name ? { hint: epicKey } : {}),
    short: epicKey,
    current,
  });
  if (isEpic) return [project, epicLevel(key, summary, true)];
  return [
    project,
    ...(epic && epic.key !== key
      ? [epicLevel(epic.key, epic.summary, false)]
      : []),
    { key, kind: 'issue', label: key, current: true },
  ];
}
