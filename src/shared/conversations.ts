// Conversations with the Assistant (docs/assistant.md › Conversations): one
// chat per window, about what its user messages tag (`#PAY-12`), and
// optionally a scope that is no issue (a rule, a project, My work), listed
// on the Assistant page. Stored in the app's database (tables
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
import type { DraftTarget, SkillRead } from './skills';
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
 * `notFound`, a skill that reads code and no branch or commit in the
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
    /** Without a skill, where the answer goes as a draft. */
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
 * Jira work a rule's Ask the Assistant is about: what its scope picker
 * picks. Issues and an epic reach a chat as its tags (`chatSubject`); the
 * rest as its scope.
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
 * What a chat is about besides its tags: Jira work that is no issue (My
 * work, a project, a sprint, a JQL query), or one of the user's rules (the
 * Rules page's ✦ Assistant side; its chats are that rule's). Issues and
 * epics are tags, never a scope.
 */
export type ConversationScope =
  | Exclude<WorkScope, { kind: 'issues' } | { kind: 'epic' }>
  | { kind: 'rule'; id: string }
  /** A release by name, across the projects it's in (`4.2`). */
  | { kind: 'release'; name: string };

/**
 * What a chat asked about `scope` starts with: issues and an epic as its
 * tags (named in its first message), anything else as its scope.
 */
export function chatSubject(scope: WorkScope | ConversationScope | undefined): {
  scope?: ConversationScope;
  tags: string[];
} {
  switch (scope?.kind) {
    case undefined:
      return { tags: [] };
    case 'issues':
      return { tags: [...new Set(scope.keys)] };
    case 'epic':
      return { tags: [scope.key] };
    default:
      return { scope, tags: [] };
  }
}

/** Tags as a message names them: `#PAY-12 #PAY-14`. */
export const tagsText = (tags: readonly string[]) =>
  tags.map((key) => `#${key}`).join(' ');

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
export function scopeLabel(
  scope: WorkScope | ConversationScope | undefined,
): string {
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
    case 'release':
      return `Release ${scope.name}`;
    default:
      return 'General';
  }
}

/** A context chip: what the conversation gives the model (removable, addable). */
export type ContextPart = SkillRead | 'epic';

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
  /** What it's about besides its tags (a rule, a project, My work). */
  scope?: ConversationScope;
  /**
   * The issue keys its user messages name (`conversationTags`), first named
   * first; stored so a chat is found by what it tags (`mentions`).
   */
  tags: string[];
  /**
   * The issue a skill, a draft or the code search is for, picked among
   * several tags (`TargetQuestion`), or named by a skill run on an issue.
   * Counts while it is still one of the tags (`chatTarget`).
   */
  target?: string;
  /** The first skill's name, or the first words asked; editable. */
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
  /** The issue it goes to: its turn's target. */
  issueKey: string;
  /** Settled for the issue: a named field is its field, or a comment. */
  target: DraftTarget;
  /** Markdown; the user's edit replaces it. */
  text: string;
  state: 'draft' | 'posted' | 'saved' | 'discarded';
  /**
   * When it was posted or saved (`assistant.applyReplyDraft`): a field's origin
   * line ("Accepted from Assistant by you · 12m") and the issue's Activity.
   */
  appliedAt?: number;
}

/**
 * A rule the Assistant proposed (`propose_rule`, docs/rules.md › From the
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
  /** What was asked, short: a skill's name or the first line. */
  ask?: string;
  /** The prompt as it went, cut to the app's limit. */
  prompt: string;
  /** What Open again runs. */
  params: {
    tags?: string[];
    scope?: ConversationScope;
    skillId?: string;
    text?: string;
    repoId?: string;
  };
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  /**
   * `user`: asked in the app (or a skill's request); `assistant`: the
   * model's answer; `tool`: a tool call and its result, kept for the next
   * turn's history (not drawn as a message); `system`: a note from the app
   * in the conversation (a repository question, `repoQuestion`; a handoff
   * to an outside app, `handoff`), never replayed to the model.
   */
  role: 'user' | 'assistant' | 'tool' | 'system';
  /** Markdown. A `tool` message: the result, trimmed. */
  text: string;
  /** The skill a user message ran, or an answer answered. */
  skillId?: string;
  /** On an answer whose skill targets a comment, the description or a field. */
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
   * `no-change`, a rule's skill that reads code found no branch or commit
   * for the issue.
   */
  reason?: AssistantTurn['reason'];
  /** On a `system` message: which repository to read (drawn by `RepoQuestionContainer`). */
  repoQuestion?: RepoQuestion;
  /** On a `system` message: which issue a turn is for (drawn by `TargetQuestionContainer`). */
  targetQuestion?: TargetQuestion;
  /** On a `system` message: the chat went to an outside app. */
  handoff?: AgentHandoff;
  /** On an answer: the rule it proposed (drawn by `RuleCardContainer`). */
  rule?: MessageRule;
  createdAt: number;
}

/**
 * The Assistant page's history groups, in its order: the user's chats, and
 * those a rule or a schedule started (origin other than the app).
 */
export type ConversationGroup = 'chats' | 'scheduled';

export const CONVERSATION_GROUPS: Record<ConversationGroup, string> = {
  chats: 'Chats',
  scheduled: 'Scheduled',
};

/** A conversation's history group. */
export function conversationGroup(
  conversation: Pick<Conversation, 'origin'>,
): ConversationGroup {
  return conversation.origin.kind === 'app' ? 'chats' : 'scheduled';
}

/** A conversation as the Assistant page lists it. */
export interface ConversationSummary {
  conversation: Conversation;
  /** Its history group. */
  group: ConversationGroup;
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
  /** The history group: the user's chats, or a rule's and a schedule's. */
  kind?: ConversationGroup;
  /** One rule's conversations (scope `rule`). */
  ruleId?: string;
  /** One project's conversations (scope `project`). */
  projectKey?: string;
  /** The conversations whose tags (`conversationTags`) include this key. */
  mentions?: string;
  /** Words in the title, a tag or its summary, or the messages. */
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

/**
 * What a new chat on the Assistant page is about besides what it tags: My
 * work (This week narrows it), or a project (a project chat moved there).
 */
export type NewChatAbout =
  | { kind: 'myWork' }
  | { kind: 'project'; key: string };

/** The scope a new chat starts with: This week narrows My work. */
export function newChatScope(
  about: NewChatAbout,
  week: boolean,
): ConversationScope {
  return about.kind === 'project'
    ? { kind: 'project', key: about.key }
    : { kind: 'myWork', ...(week ? { since: 'week' as const } : {}) };
}

// ── A chat's context ────────────────────────────────────────────────────

/** What a chat's Open opens for its scope, if one thing. */
export type ScopeTarget = { kind: 'myWork' } | { kind: 'rule'; id: string };

export function scopeTarget(
  scope: ConversationScope | undefined,
): ScopeTarget | undefined {
  switch (scope?.kind) {
    case 'myWork':
      return { kind: 'myWork' };
    case 'rule':
      return { kind: 'rule', id: scope.id };
    default:
      return undefined;
  }
}

/** The epics of the issues a chat tags or its answers mention, once each. */
export function mentionedEpics(
  found: ReadonlyMap<string, IssueDetails>,
): IssueRef[] {
  const byKey = new Map<string, IssueRef>();
  for (const details of found.values()) {
    const epic = details.issue.epic;
    if (epic && !byKey.has(epic.key)) byKey.set(epic.key, epic);
  }
  return [...byKey.values()];
}

/**
 * A conversation's tags: the issue keys its user messages name (`#PAY-12`,
 * or the bare key), first named first, each once. What the Assistant reads
 * into its context, and what a skill runs on (one tag: it; several: the
 * user picks).
 */
export function conversationTags(
  messages: readonly Pick<ConversationMessage, 'role' | 'text'>[],
): string[] {
  const tags = new Set<string>();
  for (const message of messages) {
    if (message.role !== 'user') continue;
    for (const key of tagsIn(message.text)) tags.add(key);
  }
  return [...tags];
}

/** A draft issue's tag (`#D-3`): only with its `#`, never bare. */
const DRAFT_TAG = /(?<![\w-])#(D-[1-9]\d*)\b/g;

/**
 * The tags one message names, in order, once each: Jira keys (`#PAY-12`
 * or bare), and draft issues' keys written with their `#` (`#D-3`).
 */
export function tagsIn(text: string): string[] {
  const keys = issueKeysIn(text);
  const drafts = [...text.matchAll(DRAFT_TAG)];
  if (drafts.length === 0) return keys;
  const found = [
    ...keys.map((key) => ({ key, at: text.indexOf(key) })),
    ...drafts.map((match) => ({ key: match[1], at: match.index })),
  ].sort((a, b) => a.at - b.at);
  return [...new Set(found.map((tag) => tag.key))];
}

/** Tags with `more` after them, each once (a chat's, after a message). */
export const addTags = (tags: readonly string[], more: readonly string[]) => [
  ...new Set([...tags, ...more]),
];

// ── The issue a turn is for ─────────────────────────────────────────────

/**
 * "Which issue is this for?" (docs/assistant.md › Tags): a skill, a draft
 * or the code search needs one issue, and the chat tags several (or none).
 * Stored on a `system` message; the turn waits (`paused`) until it's
 * answered (`assistant.answerTargetQuestion`), or the user's next message
 * is one `#tag` alone. Anything else asked meanwhile drops it (`dropped`),
 * and the next skill asks again. `assistant.changeTargetAnswer` opens an
 * answered one again for the next turn.
 */
export interface TargetQuestion {
  /** The chat's tags when asked, a button each; none: type a `#tag`. */
  candidates: string[];
  /** The turn it holds; gone once that turn runs again. */
  paused?: {
    turnId: string;
    /** The user message the turn answers. */
    requestId: string;
    /** Without a skill, where the answer goes as a draft. */
    target?: DraftTarget;
    /** Answering an earlier request again. */
    regenerate: boolean;
  };
  /** The issue picked. */
  answer?: string;
  answeredAt?: number;
  /** Something else was asked instead: its turn didn't run. */
  dropped?: boolean;
}

/** The question's line: what it asks, or what became of it. */
export function targetQuestionText(question: TargetQuestion): string {
  if (question.answer) return `For ${question.answer}`;
  if (question.dropped) return 'Not answered: ask again to pick an issue';
  return question.candidates.length > 0
    ? 'Which issue is this for?'
    : 'Which issue is this for? Tag it with #, as #PAY-12.';
}

/**
 * The issue a chat's turn is for, from its tags: the only one, else the
 * one picked (while still tagged); null when it must ask.
 */
export function chatTarget(
  conversation: Pick<Conversation, 'tags' | 'target'>,
): string | null {
  const { tags, target } = conversation;
  if (tags.length === 1) return tags[0];
  return target && tags.includes(target) ? target : null;
}

/** A message that is one tag alone (`#PAY-12`): it answers an open question. */
export function loneTag(text: string): string | null {
  const keys = tagsIn(text);
  if (keys.length !== 1) return null;
  return text.replace(/#/g, '').trim().toUpperCase() === keys[0]
    ? keys[0]
    : null;
}
