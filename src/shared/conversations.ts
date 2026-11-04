// Conversations with the Assistant (docs/plans/assistant-v2.md ›
// Conversations): one per issue on its Assistant tab, or general with a
// scope, listed on the Assistant page. Stored in the app's database (tables
// `conversations`, `conversation_messages`); live progress of a turn is the
// `assistant.turns` store.

import type { AgentTarget } from './agents';
import type {
  AssistantTurn,
  DraftBasis,
  RepoChoice,
  TurnOrigin,
} from './assistant';
import type { IssueDetails } from './data/issue-models';
import type { IssueRef } from './data/models';
import { fieldOfTarget } from './field-suggestions';
import { listed, plural } from './format';
import { issueKeysIn } from './issue-key';
import type { DraftTarget, RecipeRead } from './recipes';
import type { RuleCheck } from './rules/check';
import type { Rule } from './rules/model';
import { groupKey, type TreeNode } from './tree';

/** A repository the question offers, with why ("project MKT", "label web"). */
export interface RepoQuestionCandidate {
  id: string;
  /** Its name when asked; the linked repository's current name wins. */
  name: string;
  /** Why it's offered, shown faint at the menu row's end. */
  reason: string;
  /** Ticked when the question opens. */
  suggested?: boolean;
}

/**
 * How a repository question was answered: these repositories, all of them
 * (`all`), without code, or skipped. The pick is also the project's default
 * for the next question (`projectRepos`).
 */
export type RepoAnswer =
  | { kind: 'repos'; repoIds: string[] }
  | { kind: 'all' }
  | { kind: 'withoutCode' }
  | { kind: 'skipped' };

/**
 * A turn that needed code and couldn't tell which repository to read
 * (docs/assistant.md › Repositories): `ambiguous`, several linked and no
 * code names the issue (or no issue to look for); `missing`, none linked;
 * `notFound`, a recipe that reads code and no branch or commit in the
 * repositories it searched mentions the key. Stored on a `system` message;
 * the turn waits (`paused`) until it's answered
 * (`assistant.answerRepoQuestion`, `assistant.answerWithoutCode`,
 * `assistant.skipRepoQuestion`, or `assistant.retryRepoQuestion` for
 * `notFound`); `assistant.changeRepoAnswer` opens it again for the next turn.
 */
export interface RepoQuestion {
  kind: 'ambiguous' | 'missing' | 'notFound';
  /** The issue's project (`*` for none): where the pick becomes the default. */
  projectKey: string;
  /** NotFound: the key looked for ("No branch or commits mention PAY-12…"). */
  issueKey?: string;
  /** NotFound: the repositories searched, by name as they were then. */
  searched?: string[];
  /** Every linked repository; ambiguous: the project's last pick ticked. */
  candidates: RepoQuestionCandidate[];
  /** The turn it holds; gone once that turn runs again. */
  paused?: {
    turnId: string;
    /** The user message the turn answers. */
    requestId: string;
    /** Without a recipe, where the answer goes as a draft. */
    target?: DraftTarget;
    /** Answering an earlier request again. */
    regenerate: boolean;
  };
  answer?: RepoAnswer;
  answeredAt?: number;
}

/** A change not found, in words: "No branch or commits mention PAY-12 in web, api". */
export function notFoundText(issueKey: string, searched: string[]): string {
  return searched.length > 0
    ? `No branch or commits mention ${issueKey} in ${searched.join(', ')}`
    : `No branch or commits mention ${issueKey}`;
}

/** A repository question's menu button: one name, `a +2`, or a prompt to choose. */
export function pickedText(names: string[]): string {
  if (names.length === 0) return 'Choose…';
  return names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
}

/** An answered repository question's line, before its Change. */
export function answerText(
  question: RepoQuestion,
  answer: RepoAnswer,
  nameOf: (id: string) => string | undefined,
): string {
  switch (answer.kind) {
    case 'repos': {
      const names = answer.repoIds.map(
        (id) =>
          nameOf(id) ??
          question.candidates.find((c) => c.id === id)?.name ??
          'a removed repository',
      );
      return `Using ${names.join(', ')}`;
    }
    case 'all':
      return 'Using all repositories';
    case 'withoutCode':
      return question.kind === 'notFound'
        ? 'Answered from Jira only'
        : 'Answered without code';
    case 'skipped':
      return question.kind === 'notFound'
        ? 'Skipped: no change found'
        : 'No repository linked';
  }
}

/**
 * Jira work a general conversation (or a rule's Ask the Assistant) is
 * about: what the New conversation dialog and a rule pick.
 */
export type WorkScope =
  | { kind: 'issues'; keys: string[] }
  /** `since: 'week'`: what moved since the week began (the new chat's This week). */
  | { kind: 'epic'; key: string; since?: 'week' }
  | { kind: 'myWork'; since?: 'week' }
  /** A Jira project: its epics and issues (a project chat in the Assistant). */
  | { kind: 'project'; key: string }
  /** The open sprint (active, else next) of the user's issues; or one by name. */
  | { kind: 'sprint'; name?: string }
  | { kind: 'jql'; jql: string };

/**
 * What a general conversation is about, instead of one issue: Jira work,
 * or one of the user's rules (the Rules page's ✦ Assistant side; its
 * chats are that rule's).
 */
export type ConversationScope = WorkScope | { kind: 'rule'; id: string };

/** A work scope's kind: what the New conversation dialog and a rule pick. */
export type ScopeKind = WorkScope['kind'];

/** Each kind's name, in the pickers' order. */
export const SCOPE_KINDS: Record<ScopeKind, string> = {
  myWork: 'My work',
  project: 'Project',
  sprint: 'Sprint',
  epic: 'Epic',
  issues: 'Issues',
  jql: 'JQL',
};

/** Issue keys typed in a field: `PAY-12, pay-14` → `PAY-12`, `PAY-14`. */
const keysIn = (text: string) => issueKeysIn(text.toUpperCase());

/** The scope a kind and its typed value describe; null while incomplete. */
export function scopeOf(kind: ScopeKind, value: string): WorkScope | null {
  const text = value.trim();
  switch (kind) {
    case 'myWork':
      return { kind: 'myWork' };
    case 'sprint':
      return text ? { kind: 'sprint', name: text } : { kind: 'sprint' };
    case 'project': {
      const key = text.toUpperCase();
      return /^[A-Z][A-Z0-9_]*$/.test(key) ? { kind: 'project', key } : null;
    }
    case 'epic': {
      const key = keysIn(text)[0];
      return key ? { kind: 'epic', key } : null;
    }
    case 'issues': {
      const keys = keysIn(text);
      return keys.length > 0 ? { kind: 'issues', keys } : null;
    }
    case 'jql':
      return text ? { kind: 'jql', jql: text } : null;
  }
}

/** Keys a scope names before it counts them instead. */
const KEYS_NAMED = 3;

/**
 * What a conversation's scope is about, in a few words, the same for a
 * chat's title, its row, a rule's sentence and an Inbox item: `PAY-12`,
 * `PAY-12 and PAY-14`, `Epic PAY-1 · This week`, `My work`; none: General.
 */
export function scopeLabel(scope: ConversationScope | undefined): string {
  if (scope && 'since' in scope && scope.since === 'week') {
    return `${scopeLabel({ ...scope, since: undefined })} · This week`;
  }
  switch (scope?.kind) {
    case 'issues':
      if (scope.keys.length === 0) return 'The matched issues';
      return scope.keys.length > KEYS_NAMED
        ? plural(scope.keys.length, 'issue')
        : listed(scope.keys);
    case 'epic':
      return `Epic ${scope.key}`;
    case 'myWork':
      return 'My work';
    case 'project':
      return `Project ${scope.key}`;
    case 'sprint':
      return scope.name ?? 'Current sprint';
    case 'jql':
      return scope.jql ? `JQL: ${scope.jql}` : 'JQL';
    case 'rule':
      return 'About a rule';
    default:
      return 'General';
  }
}

/** A context chip: what the conversation gives the model (removable, addable). */
export type ContextPart = RecipeRead | 'epic';

/** Every part, in chip order: the default context of an issue's conversation. */
export const CONTEXT_PARTS: ContextPart[] = [
  'issue',
  'comments',
  'fields',
  'epic',
  'code',
];

/**
 * A new issue conversation's chips: every part, less Code while the
 * preference `useCode` is off or no repository is linked.
 */
export function defaultIssueContext(
  useCode: boolean,
  hasRepos: boolean,
): ContextPart[] {
  return useCode && hasRepos
    ? [...CONTEXT_PARTS]
    : CONTEXT_PARTS.filter((part) => part !== 'code');
}

export interface Conversation {
  id: string;
  /** The issue it's about; absent for a general conversation. */
  issueKey?: string;
  /** A general conversation's scope. */
  scope?: ConversationScope;
  /** The first recipe's name, or the first words asked; editable. */
  title: string;
  /** The Repositories picker. */
  repos: RepoChoice;
  /** The context chips. */
  context: ContextPart[];
  /** Started by a rule or a schedule ("scheduled" on the Assistant page). */
  origin: TurnOrigin;
  createdAt: number;
  updatedAt: number;
}

/** A draft in a message: what it would post, where, and what became of it. */
export interface MessageDraft {
  /** Settled for the issue: a named field is its field, or a comment. */
  target: DraftTarget;
  /** Markdown; the user's edit replaces it. */
  text: string;
  state: 'draft' | 'posted' | 'saved' | 'discarded';
  /**
   * When it was posted or saved (`assistant.applyDraft`): a field's origin
   * line ("Accepted from Assistant by you · 12m") and the issue's Activity.
   */
  appliedAt?: number;
}

/**
 * A rule the Assistant proposed (`rules_propose`, docs/rules.md › From the
 * Assistant and MCP): a rule card on its answer. Nothing is saved until the
 * user clicks Create rule (`ruleCreate`, or `ruleSave` when it changes a
 * saved rule); the card counts as created while the rules hold it.
 */
export interface MessageRule {
  /** The rule, built by `rules.draft` (or a saved rule, changed). */
  rule: Rule;
  /** What `rules.check` found when it was proposed; absent when it couldn't run. */
  check?: RuleCheck;
  /** It changes this saved rule (same id) instead of adding one. */
  replaces?: { id: string; name: string };
  /** Dismissed (`messageRuleState`, undoable): the card folds to one line. */
  state: 'proposed' | 'dismissed';
}

/**
 * A conversation started in an outside AI app (docs/open-in-apps.md): what
 * was handed over, never what became of it: the app is out of sight.
 */
export interface AgentHandoff {
  target: AgentTarget;
  /** `copied`: no app took the link, so the prompt went to the clipboard. */
  status: 'opened' | 'copied';
  /** The repository's name, when it opened in one. */
  folder?: string;
  /** What was asked, short: a recipe's name or the first line. */
  ask?: string;
  /** The prompt as it went, cut to the app's limit. */
  prompt: string;
  /** What Open again runs. */
  params: {
    issueKey?: string;
    scope?: ConversationScope;
    recipeId?: string;
    text?: string;
    repoId?: string;
  };
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  /**
   * `user`: asked in the app (or a recipe's request); `assistant`: the
   * model's answer; `tool`: a tool call and its result, kept for the next
   * turn's history (not drawn as a message); `system`: a note from the app
   * in the conversation (a repository question, `repoQuestion`; a handoff
   * to an outside app, `handoff`), never replayed to the model.
   */
  role: 'user' | 'assistant' | 'tool' | 'system';
  /** Markdown. A `tool` message: the result, trimmed. */
  text: string;
  /** The recipe a user message ran, or an answer answered. */
  recipeId?: string;
  /** On an answer whose recipe targets a comment, the description or a field. */
  draft?: MessageDraft;
  /** On an answer: what it read. */
  basis?: DraftBasis;
  /** On an answer: the steps it took, as shown while running. */
  steps?: string[];
  /** On a `tool` message: which tool, its input, and how long it ran. */
  /** `at`: when it began, from the turn's start (with `ms`, its bar). */
  tool?: { name: string; input: unknown; ms?: number; at?: number };
  /** On a failed answer: why, in words for the user. */
  error?: string;
  /**
   * What would fix it: a model or a repository in Settings › Model; or
   * `no-change`, a rule's recipe that reads code found no branch or commit
   * for the issue.
   */
  reason?: AssistantTurn['reason'];
  /** On a `system` message: which repository to read (drawn by `RepoQuestionContainer`). */
  repoQuestion?: RepoQuestion;
  /** On a `system` message: the chat went to an outside app. */
  handoff?: AgentHandoff;
  /** On an answer: the rule it proposed (drawn by `RuleCardContainer`). */
  rule?: MessageRule;
  createdAt: number;
}

/**
 * The Assistant page's history groups, in its order: an issue's chats, an
 * epic's (its own chats, and general ones scoped to it), general ones, a
 * rule's (asked about from the Rules page), and those a rule or a schedule
 * started (origin other than the app).
 */
export type ConversationGroup =
  | 'issues'
  | 'epics'
  | 'general'
  | 'rules'
  | 'scheduled';

export const CONVERSATION_GROUPS: Record<ConversationGroup, string> = {
  issues: 'Issues',
  epics: 'Epics',
  general: 'General',
  rules: 'Rules',
  scheduled: 'Scheduled',
};

/** A conversation's history group; `issueType` is its issue's type name. */
export function conversationGroup(
  conversation: Pick<Conversation, 'issueKey' | 'scope' | 'origin'>,
  issueType: string | undefined,
): ConversationGroup {
  if (conversation.origin.kind !== 'app') return 'scheduled';
  if (conversation.issueKey) {
    return issueType?.trim().toLowerCase() === 'epic' ? 'epics' : 'issues';
  }
  switch (conversation.scope?.kind) {
    case 'epic':
      return 'epics';
    case 'rule':
      return 'rules';
    default:
      return 'general';
  }
}

/** A conversation as the Assistant page lists it. */
export interface ConversationSummary {
  conversation: Conversation;
  /** Its history group. */
  group: ConversationGroup;
  /**
   * The issue it's about (its own, or a general chat's epic scope), when the
   * app holds it: what the history row shows beside the key.
   */
  issueSummary?: string;
  /** That issue's type name ("Story", "Epic"), for the row's icon. */
  issueType?: string;
  /** A rule's chat: the rule's name, while it exists. */
  ruleName?: string;
  /** The newest user or assistant message, shortened. */
  last?: { role: 'user' | 'assistant'; text: string; at: number };
  /** The last thing done went to an outside app, later than `last`. */
  handoff?: { target: AgentTarget; ask?: string; at: number };
  /** An answer has a draft still waiting (state `draft`). */
  hasDraft: boolean;
}

/** Which conversations the Assistant page shows. */
export interface ConversationFilter {
  kind?: 'issue' | 'general' | 'scheduled';
  /** One issue's conversations. */
  issueKey?: string;
  /** One rule's conversations (scope `rule`). */
  ruleId?: string;
  /** One project's conversations (scope `project`). */
  projectKey?: string;
  /** The conversations whose tags (`conversationTags`) include this key. */
  mentions?: string;
  /** Words in the title, the issue key or summary, or the messages. */
  text?: string;
}

/**
 * A rule chat's starter questions (the Rules page's ✦ Assistant side):
 * asked as written, about the rule the chat is scoped to.
 */
export const RULE_QUESTIONS: readonly {
  id: string;
  name: string;
  detail: string;
}[] = [
  {
    id: 'why-not',
    name: 'Why didn’t this fire?',
    detail: 'From its recent runs and what matches now',
  },
  {
    id: 'explain',
    name: 'Explain this rule',
    detail: 'What it catches, when it runs and what it does',
  },
  {
    id: 'improve',
    name: 'Suggest improvements',
    detail: 'A changed rule as a card, to save over this one',
  },
];

/**
 * An epic chat's starter questions (the window's chat about an epic):
 * asked as written, in the epic's own chat.
 */
export const EPIC_QUESTIONS: readonly {
  id: string;
  name: string;
  detail: string;
}[] = [
  {
    id: 'whats-left',
    name: 'What’s left before this epic is done?',
    detail: 'Open issues by status, the blockers first',
  },
  {
    id: 'at-risk',
    name: 'Is it on track for its target?',
    detail: 'Its pace against its date, and what slips',
  },
  {
    id: 'this-week',
    name: 'What moved this week?',
    detail: 'Issues started, finished and stuck',
  },
  {
    id: 'summary',
    name: 'Summarise the epic',
    detail: 'Where it stands, in a few lines',
  },
];

/**
 * A project chat's starter questions (the window's chat about a project):
 * asked as written, about the project the chat is scoped to.
 */
export const PROJECT_QUESTIONS: readonly {
  id: string;
  name: string;
  detail: string;
}[] = [
  {
    id: 'at-risk',
    name: 'Which epics are at risk?',
    detail: 'Epics behind their target, and why',
  },
  {
    id: 'this-week',
    name: 'What moved this week?',
    detail: 'Issues started, finished and stuck, by epic',
  },
  {
    id: 'unclaimed',
    name: 'What needs an owner?',
    detail: 'Open issues with no one on them, oldest first',
  },
  {
    id: 'summary',
    name: 'Summarise the project',
    detail: 'Where each epic stands, in a few lines',
  },
];

/** One conversation in full, oldest message first. */
export interface ConversationDetail {
  conversation: Conversation;
  messages: ConversationMessage[];
}

/** The newest answer whose draft still waits (Post, Save to field). */
export function waitingDraft(
  messages: readonly ConversationMessage[] | undefined,
): ConversationMessage | null {
  return (
    messages?.findLast(
      (message) =>
        message.draft?.state === 'draft' &&
        // A field's suggestion is accepted in the field, not from the chat.
        !fieldOfTarget(message.draft.target),
    ) ?? null
  );
}

/**
 * Every issue the answers name, once each: the newest answer's first (in
 * the order it names them), then the one before, and so on.
 */
export function mentionedKeys(
  messages: readonly ConversationMessage[],
): string[] {
  const keys = new Set<string>();
  for (let at = messages.length - 1; at >= 0; at--) {
    const message = messages[at];
    if (message.role !== 'assistant' || message.error) continue;
    for (const key of issueKeysIn(message.text)) keys.add(key);
  }
  return [...keys];
}

// ── The history ─────────────────────────────────────────────────────────

/** A row of the history: a group, or a chat in it. */
export type HistoryNode =
  | { kind: 'group'; group: ConversationGroup; title: string; count: number }
  | { kind: 'chat'; summary: ConversationSummary };

/**
 * The history as a two-level tree: each group with its chats newest first,
 * and the groups in the order of their newest chat (`summaries` come newest
 * first), so a chat just started or answered is at the top.
 */
export function historyTree(
  summaries: readonly ConversationSummary[],
): TreeNode<HistoryNode>[] {
  const byGroup = new Map<ConversationGroup, ConversationSummary[]>();
  for (const summary of summaries) {
    const list = byGroup.get(summary.group) ?? [];
    list.push(summary);
    byGroup.set(summary.group, list);
  }
  return [...byGroup].map(([group, list]) => ({
    // Conversation ids are UUIDs: a group's key never meets one.
    key: groupKey(group),
    item: {
      kind: 'group',
      group,
      title: CONVERSATION_GROUPS[group],
      count: list.length,
    },
    children: list.map((summary) => ({
      key: summary.conversation.id,
      item: { kind: 'chat', summary },
    })),
  }));
}

/** The list's chats in its order, for moving on from a deleted one. */
export const orderedChats = (roots: readonly TreeNode<HistoryNode>[]) =>
  roots.flatMap((root) =>
    (root.children ?? []).flatMap((node) =>
      node.item.kind === 'chat' ? [node.item.summary] : [],
    ),
  );

/** The newest chat, as the list orders it. */
export function newestChatId(summaries: readonly ConversationSummary[]) {
  return orderedChats(historyTree(summaries))[0]?.conversation.id ?? null;
}

// ── A new chat: what it's about ─────────────────────────────────────────

/** What the new chat's box is about: My work, or an issue or epic picked with #. */
export type NewChatAbout =
  | { kind: 'myWork' }
  | { kind: 'issue'; key: string }
  | { kind: 'epic'; key: string }
  /** A project's key (a project chat moved to the page). */
  | { kind: 'project'; key: string };

/** This week applies to a list (My work, an epic), not to one issue. */
export const weekApplies = (about: NewChatAbout) => about.kind !== 'issue';

/**
 * The scope a new chat starts with: This week narrows My work or an epic to
 * what was updated since the week began; an issue is itself.
 */
export function newChatScope(
  about: NewChatAbout,
  week: boolean,
): ConversationScope {
  const since = week && weekApplies(about) ? { since: 'week' as const } : {};
  switch (about.kind) {
    case 'myWork':
      return { kind: 'myWork', ...since };
    case 'epic':
      return { kind: 'epic', key: about.key, ...since };
    case 'project':
      return { kind: 'project', key: about.key };
    case 'issue':
      return { kind: 'issues', keys: [about.key] };
  }
}

// ── A general chat's context ────────────────────────────────────────────

/** The scope's epic, when it is about one (to show its progress). */
export function scopeEpic(scope: ConversationScope | undefined) {
  return scope?.kind === 'epic' ? scope.key : undefined;
}

/** What a general chat's Open opens for its scope, if one thing. */
export type ScopeTarget =
  | { kind: 'issue'; key: string }
  | { kind: 'myWork' }
  | { kind: 'rule'; id: string };

export function scopeTarget(
  scope: ConversationScope | undefined,
): ScopeTarget | undefined {
  switch (scope?.kind) {
    case 'epic':
      return { kind: 'issue', key: scope.key };
    case 'issues':
      return scope.keys.length === 1
        ? { kind: 'issue', key: scope.keys[0] }
        : undefined;
    case 'myWork':
      return { kind: 'myWork' };
    case 'rule':
      return { kind: 'rule', id: scope.id };
    default:
      return undefined;
  }
}

/** The epics of what a chat mentions, the scope's own first. */
export function mentionedEpics(
  scope: ConversationScope | undefined,
  found: ReadonlyMap<string, IssueDetails>,
): IssueRef[] {
  const byKey = new Map<string, IssueRef>();
  const own = scopeEpic(scope);
  if (own) byKey.set(own, { key: own, summary: '' });
  for (const details of found.values()) {
    const epic = details.issue.epic;
    if (epic && !byKey.has(epic.key)) byKey.set(epic.key, epic);
  }
  return [...byKey.values()];
}

/**
 * A conversation's tags: the issue keys its user messages name (`#PAY-12`,
 * or the bare key), first named first, each once. What the Assistant reads
 * into its context, and what a recipe runs on (one tag: it; several: the
 * user picks).
 */
export function conversationTags(
  messages: readonly Pick<ConversationMessage, 'role' | 'text'>[],
): string[] {
  const tags = new Set<string>();
  for (const message of messages) {
    if (message.role !== 'user') continue;
    for (const key of issueKeysIn(message.text)) tags.add(key);
  }
  return [...tags];
}
