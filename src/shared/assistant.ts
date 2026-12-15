// The Assistant: an agent that reads a project's linked repository and an
// issue, then drafts something for the user to review (docs/assistant.md).
// Shared by main (runs it) and the renderer (starts it, shows the draft).

import { commonFolder, formatSeconds, listed, plural } from './format';

/**
 * Where the model runs. `openai-compatible`: any server with that API, local
 * or remote. `anthropic`: Claude with an API key. `openai`: OpenAI (GPT,
 * Codex models) with an API key. `claude-cli`, `codex-cli`: a coding CLI
 * installed and signed in on this computer, run headless
 * (shared/assistant-cli.ts; a prototype).
 */
export type AssistantProvider =
  | 'off'
  | 'openai-compatible'
  | 'anthropic'
  | 'openai'
  | 'claude-cli'
  | 'codex-cli';

export const ASSISTANT_PROVIDERS: AssistantProvider[] = [
  'off',
  'anthropic',
  'openai',
  'openai-compatible',
  'claude-cli',
  'codex-cli',
];

/** The model settings (preference `assistant`); an API key, if any, is in the keychain. */
export interface AssistantSettings {
  provider: AssistantProvider;
  /** The endpoint's base URL, usually ending in `/v1`; `openai-compatible` only. */
  baseUrl: string;
  /** The model's name at that endpoint. */
  model: string;
}

/** The providers whose endpoint is fixed: the base URL setting is theirs only. */
const PROVIDER_URLS: Partial<Record<AssistantProvider, string>> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
};

/** The endpoint the provider calls: its own, or the one set for a compatible server. */
export const providerBaseUrl = (settings: AssistantSettings) =>
  PROVIDER_URLS[settings.provider] ?? settings.baseUrl;

/** Whether the provider's endpoint is fixed (Claude, OpenAI). */
export const fixedEndpoint = (provider: AssistantProvider) =>
  PROVIDER_URLS[provider] !== undefined;

const COMPANIES: Partial<Record<AssistantProvider, string>> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  'claude-cli': 'Anthropic',
  'codex-cli': 'OpenAI',
};

/** Who runs the model, in a sentence: "Anthropic", "OpenAI", "the endpoint". */
export const providerCompany = (provider: AssistantProvider) =>
  COMPANIES[provider] ?? 'the endpoint';

/** The model a provider starts with when it's picked. */
export const DEFAULT_PROVIDER_MODEL: Partial<
  Record<AssistantProvider, string>
> = {
  anthropic: 'claude-opus-5-5',
  // The CLI's own choice.
  'claude-cli': 'default',
  'codex-cli': 'default',
};

export const DEFAULT_ASSISTANT: AssistantSettings = {
  provider: 'off',
  baseUrl: '',
  model: '',
};

/**
 * A model is chosen (Settings › Model): a provider and a model's name.
 * Until then turns fail at once, and the side panel has no Assistant.
 */
export function assistantSetUp(settings: AssistantSettings): boolean {
  return settings.provider !== 'off' && settings.model.trim() !== '';
}

/**
 * The Assistant shows: its module is on (Settings › Features) and a model
 * is set up. What hides it without a model hides it with the module off.
 */
export const assistantOn = (prefs: {
  assistant: AssistantSettings;
  modules: { assistant: boolean };
}) => prefs.modules.assistant && assistantSetUp(prefs.assistant);

/**
 * The stored preference `repos` of earlier versions: Jira project key → a
 * local folder holding its code. Read into `repositories`
 * (`repositoriesFromRepoMap`) while that has never been saved.
 */
export type RepoMap = Record<string, string>;

/**
 * A linked repository (preference `repositories`): a local folder the
 * Assistant reads, never changes. Nothing else: no roles or mappings; when
 * a chat can't tell which to read, it asks.
 */
export interface Repository {
  /** Stable id, made when it's added (`repo-…`). */
  id: string;
  /** Unique among repositories; prefixes its paths in code tools (`northwind/src/…`). */
  name: string;
  /** Absolute folder. */
  path: string;
}

/**
 * Which repositories a chat reads: `auto` (not chosen yet: the only one
 * linked, or those whose branches or commits name the issue, else it asks),
 * `all` (every linked repository, those linked later too), or chosen ids
 * (`[]`: none, answered without code).
 */
export type RepoChoice = 'auto' | 'all' | string[];

/**
 * How a run's repositories were settled: picked in the chat, all of them,
 * the only one linked, the ones whose code names the issue, or none.
 */
export type RepoResolution = 'picked' | 'all' | 'only' | 'key' | 'none';

/** The last path segment of a folder (`/src/northwind/` → `northwind`). */
export function folderName(folder: string): string {
  const parts = folder.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? folder;
}

/**
 * The stored `repos` preference as repositories: one per folder; names made
 * unique.
 */
export function repositoriesFromRepoMap(map: RepoMap): Repository[] {
  const byPath = new Map<string, Repository>();
  for (const [project, folder] of Object.entries(map)) {
    if (byPath.has(folder)) continue;
    byPath.set(folder, {
      id: `repo-${project.toLowerCase()}`,
      name: folderName(folder),
      path: folder,
    });
  }
  const repos = [...byPath.values()];
  const used = new Set<string>();
  for (const repo of repos) {
    let name = repo.name;
    for (let n = 2; used.has(name.toLowerCase()); n++)
      name = `${repo.name}-${n}`;
    repo.name = name;
    used.add(name.toLowerCase());
  }
  return repos;
}

/** `projectRepos`' key for a chat about no one project (My work, a scope). */
export const ANY_PROJECT = '*';

/** A linked folder's state, checked on demand. */
export type RepoStatus = 'ok' | 'not-git' | 'missing';

/** What a draft rests on, shown with it. */
export interface DraftBasis {
  /** The branch it read, when one was found for the issue's key (v1: one repository). */
  branch?: string;
  /** Files it read: repo-relative in v1, `name/path` with several repositories. */
  files: string[];
  /** The repositories it read, by name, with the branch found in each. */
  repos?: { name: string; branch?: string }[];
  /** How they were chosen (Auto's step, or picked). */
  resolution?: RepoResolution;
  /** Said in the conversation: "No code mentions PAY-12 yet; read every PAY repository." */
  note?: string;
  /** Commits found for the issue's key, short hashes, newest first. */
  commits?: string[];
  /** Files the issue's change touches (`name/path` with several repositories). */
  changed?: string[];
  /** How many of the issue's comments it was given. */
  comments?: number;
  /**
   * What of Jira it was given: the chat's context chips narrowed by the
   * skill (`issue`, `comments`, `fields`, `epic`); for its sources line.
   */
  reads?: ('issue' | 'comments' | 'fields' | 'epic')[];
  model: string;
  /** The whole turn, from starting to answering. */
  ms: number;
  /** From asking the model to its first words or tool call. */
  firstMs?: number;
  /** Spent running tools (calls in one step run together, so overlapping). */
  toolMs?: number;
  /** How many times the model was called (one per step). */
  modelCalls?: number;
}

/** A tool the model called in a turn, as the chat lists it. */
export interface TurnCall {
  /** The model's call id. */
  id: string;
  name: string;
  /** In words: "Searching issues for blocked", "Reading src/app.ts". */
  label: string;
  input: unknown;
  /** What it returned, cut for showing; absent while it runs. */
  output?: string;
  /** How long it ran; absent while it runs. */
  ms?: number;
  /** When it began, from the turn's start: the waterfall's offset. */
  at?: number;
  /** It threw: `output` is the error. */
  failed?: boolean;
}

/** How the user answers an approval: once, for the rest of the chat, or no. */
export type ApprovalAnswer = 'allow' | 'allowChat' | 'deny';

/**
 * Something the answering agent asks before it does it (docs/assistant.md ›
 * Approvals): Claude Code's or Codex's own permission prompt, or Relay's
 * before a change for a model Relay runs itself. Shown in the chat, under
 * the turn, until it's answered (`assistant.answerApproval`).
 */
export interface TurnApproval {
  id: string;
  /** Who asks: "Codex", "Claude Code", "Relay". */
  asker: string;
  /** What it would do, in words: "Run a command", "Change PAY-12". */
  title: string;
  /** The command, the files, the tool's input: shown as code. */
  detail?: string;
  /** Why, when the agent says. */
  reason?: string;
}

/** Who started a turn: the user in the app, a rule's action, or a scheduled rule. */
export type TurnOrigin =
  | { kind: 'app' }
  | { kind: 'rule'; ruleId: string }
  | { kind: 'schedule'; ruleId: string };

/**
 * One model answer in a conversation, while it's queued or running and a
 * while after (store `assistant.turns`, by id). What it wrote is a message
 * in SQLite (`ConversationMessage`); this is only its live progress. Turns
 * run one at a time; rules watch this store for their turns finishing.
 */
export interface AssistantTurn {
  id: string;
  conversationId: string;
  /** The issue it is for (its chat's target, or the issue a skill ran on), if one. */
  issueKey?: string;
  /** The skill it runs, if any (a follow-up in plain words has none). */
  skillId?: string;
  /** That skill's name when the turn started ("Test instructions"). */
  skillName?: string;
  /** Whether its answer carries a draft (the skill targets a comment, the description or a field). */
  drafts: boolean;
  origin: TurnOrigin;
  /**
   * `waiting`: paused on a repository question (its `messageId`) until it's
   * answered; then it's queued again under the same id.
   */
  state: 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'cancelled';
  queuedAt: number;
  startedAt?: number;
  endedAt?: number;
  /** What it's doing, newest last ("Reading branch PAY-776…"). */
  steps: string[];
  /** The tools it called so far, in order, each with its output once back. */
  calls?: TurnCall[];
  /** What the agent waits for the user to allow, while it waits. */
  approval?: TurnApproval;
  /**
   * The answer as the model writes it (the current step's words; a step
   * that ends in tool calls starts the next one empty).
   */
  text?: string;
  /** When the model's first words or tool call came. */
  firstAt?: number;
  /** The message it wrote (done, failed with the reason, or its repository question while waiting). */
  messageId?: string;
  /** Why it failed, in words for the user. */
  error?: string;
  /**
   * What would fix a failure: a model or a repository in Settings › Model;
   * `no-change`: a rule's skill that reads code, and no branch or commit
   * mentions the issue (pushing one and running it again does).
   */
  reason?: 'no-model' | 'no-repo' | 'no-change';
}

/**
 * Where a chat stands, for the lists that show it: `answering` while a turn
 * is queued or running; `needsYou` while one waits on a repository question
 * or an answer's draft waits for review.
 */
export type ChatState = 'answering' | 'needsYou';

export function chatState(
  turns: Record<string, AssistantTurn> | undefined,
  conversationId: string,
  hasDraft: boolean,
): ChatState | null {
  let answering = false;
  for (const turn of Object.values(turns ?? {})) {
    if (turn.conversationId !== conversationId) continue;
    if (turn.state === 'waiting' || turn.approval) return 'needsYou';
    if (turn.state === 'queued' || turn.state === 'running') answering = true;
  }
  if (answering) return 'answering';
  return hasDraft ? 'needsYou' : null;
}

/** The chats answering now (a turn queued or running). */
export function answeringChats(
  turns: Record<string, AssistantTurn> | undefined,
): Set<string> {
  const ids = new Set<string>();
  for (const turn of Object.values(turns ?? {})) {
    if (turn.state === 'queued' || turn.state === 'running') {
      ids.add(turn.conversationId);
    }
  }
  return ids;
}

/** The chats a new answer started in, from one `assistant.turns` to the next. */
export function chatsStarted(
  before: Record<string, AssistantTurn> | undefined,
  after: Record<string, AssistantTurn> | undefined,
): Set<string> {
  const was = answeringChats(before);
  return new Set([...answeringChats(after)].filter((id) => !was.has(id)));
}

/** The conversation's turn in progress (queued or running), if any. */
export function activeTurnOf(
  turns: Record<string, AssistantTurn> | undefined,
  conversationId: string,
): AssistantTurn | null {
  for (const turn of Object.values(turns ?? {})) {
    if (
      turn.conversationId === conversationId &&
      (turn.state === 'queued' || turn.state === 'running')
    ) {
      return turn;
    }
  }
  return null;
}

/**
 * Whether a URL's `hostname` is this computer: localhost, *.localhost, an
 * IPv4 literal in 127.0.0.0/8, or ::1. Names that only look local
 * (127.example.com) are not.
 */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[(.*)\]$/, '$1');
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1') return true;
  const octets = host.split('.');
  return (
    octets.length === 4 &&
    octets[0] === '127' &&
    octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
  );
}

/** Whether the endpoint at `baseUrl` is on this computer (nothing leaves it). */
export function isLocalEndpoint(baseUrl: string): boolean {
  try {
    return isLocalHost(new URL(baseUrl).hostname);
  } catch {
    return false;
  }
}

/**
 * The endpoint's URL for `path` (e.g. `/models`), or why it can't be called:
 * not an http(s) URL, or an API key that would go over plain http to another
 * computer.
 */
export function endpointUrl(
  baseUrl: string,
  path: string,
  withKey: boolean,
): { url: URL } | { error: string } {
  let url: URL;
  try {
    url = new URL(`${baseUrl.trim().replace(/\/+$/, '')}${path}`);
  } catch {
    return { error: `“${baseUrl}” isn’t a URL.` };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'The endpoint must start with http:// or https://.' };
  }
  if (withKey && url.protocol === 'http:' && !isLocalHost(url.hostname)) {
    return {
      error: `The API key isn’t sent over plain http to ${url.hostname}. Use https://, or remove the key in Settings › Model.`,
    };
  }
  return { url };
}

// ── What an answer rests on, in words ───────────────────────────────────

/** Each part of Jira an answer read, as its sources line names it. */
const READ_NAMES = {
  issue: 'the issue',
  comments: 'comments',
  fields: 'fields',
  epic: 'the epic',
} as const;

/** `6 files`, `6 files in frontend/orders`, by the folder they share. */
function filesText(files: readonly string[]) {
  const folder = commonFolder(files);
  return `${plural(files.length, 'file')}${folder ? ` in ${folder}` : ''}`;
}

/**
 * What an answer rests on, in the line under it. With a repository linked
 * (`codeShown`): the branch, the commits and the changed files; otherwise a
 * sentence (`Based on 2 commits and 3 comments`, `Based on the issue, the
 * epic and comments`). Code is never named while `codeShown` is off and
 * nothing came from it; nothing read: null (never "Based on 0 files").
 */
export interface AnswerSources {
  /** The sentence; the fallback when code shows but none was found. */
  sentence: string | null;
  /** Code controls on, and code was found. */
  code?: {
    branch?: string;
    commits: string[];
    /** "6 files in frontend/orders". */
    files?: string;
    /** How many commits and files it read (`commits` shows the first few). */
    commitCount: number;
    fileCount: number;
    /** How many comments it read. */
    commentCount: number;
  };
}

export function answerSources(
  basis: DraftBasis | undefined,
  codeShown: boolean,
): AnswerSources | null {
  if (!basis) return null;
  const commits = basis.commits ?? [];
  const changed = basis.changed ?? [];
  const files = changed.length > 0 ? changed : basis.files;
  const branch =
    basis.branch ?? basis.repos?.find((repo) => repo.branch)?.branch;
  const usedCode = !!branch || commits.length > 0 || files.length > 0;
  if (codeShown && usedCode) {
    return {
      sentence: null,
      code: {
        branch,
        commits: commits.slice(0, 3),
        files: files.length > 0 ? filesText(files) : undefined,
        commitCount: commits.length,
        fileCount: files.length,
        commentCount: basis.comments ?? 0,
      },
    };
  }
  const counts = [
    ...(commits.length > 0 ? [plural(commits.length, 'commit')] : []),
    ...(basis.comments ? [plural(basis.comments, 'comment')] : []),
  ];
  if (counts.length > 0) return { sentence: `Based on ${listed(counts)}` };
  const parts: string[] = (basis.reads ?? []).map((read) => READ_NAMES[read]);
  if (usedCode) parts.push('code');
  return parts.length > 0 ? { sentence: `Based on ${listed(parts)}` } : null;
}

/**
 * What a field suggestion rests on, for its block's header (`based on 2
 * commits`); null when there's nothing to say.
 */
export function basisSentence(basis: DraftBasis | undefined): string | null {
  const sentence = answerSources(basis, false)?.sentence;
  return sentence ? sentence.replace(/^Based/, 'based') : null;
}

/** An answer's basis folded under it, in a line: "6 files · northwind, backend". */
export function basisSummary(basis: DraftBasis): string {
  const repos = basis.repos ?? [];
  return [
    // Never "0 files" (reference/assistant › Small fixes).
    basis.files.length > 0 ? plural(basis.files.length, 'file') : '',
    repos.length > 0 ? repos.map((repo) => repo.name).join(', ') : basis.branch,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * How long an answer took, from its basis: "12s · first words after 3.1s
 * · 4 model calls · tools 0.8s"; null for answers from before timings.
 */
export function timingText(basis: DraftBasis): string | null {
  if (basis.modelCalls === undefined) return null;
  return [
    formatSeconds(basis.ms),
    basis.firstMs !== undefined &&
      `first words after ${formatSeconds(basis.firstMs)}`,
    plural(basis.modelCalls, 'model call'),
    basis.toolMs ? `tools ${formatSeconds(basis.toolMs)}` : '',
    basis.model,
  ]
    .filter(Boolean)
    .join(' · ');
}
