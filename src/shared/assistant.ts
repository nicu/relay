// The Assistant: an agent that reads a project's linked repository and an
// issue, then drafts something for the user to review (docs/assistant.md).
// Shared by main (runs it) and the renderer (starts it, shows the draft).

/** Where the model runs. `openai-compatible`: any server with that API, local or remote. */
export type AssistantProvider = 'off' | 'openai-compatible';

/** The model settings (preference `assistant`); an API key, if any, is in the keychain. */
export interface AssistantSettings {
  provider: AssistantProvider;
  /** The endpoint's base URL, usually ending in `/v1`. */
  baseUrl: string;
  /** The model's name at that endpoint. */
  model: string;
}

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
 * The stored preference `repos` of earlier versions: Jira project key → a
 * local folder holding its code. Read into `repositories`
 * (`repositoriesFromRepoMap`) while that has never been saved.
 */
export type RepoMap = Record<string, string>;

/**
 * A linked repository (preference `repositories`): a local clone the
 * Assistant reads, never changes. Many-to-many with Jira projects.
 */
export interface Repository {
  /** Stable id, made when it's added (`repo-…`). */
  id: string;
  /** Unique among repositories; prefixes its paths in code tools (`storefront/src/…`). */
  name: string;
  /** Absolute folder. */
  path: string;
  /** What it is for the team: Backend, Storefront, Backoffice… */
  role?: string;
  /** Jira project keys it serves. */
  projects: string[];
  /** Jira components that point to it when no code mentions the issue's key. */
  components: string[];
  /** Jira labels that point to it, likewise. */
  labels: string[];
}

/**
 * Which repositories a run reads: `auto` (the issue's project's
 * repositories where the key shows in a branch or commit; else the
 * component / label mapping; else all of the project's), or chosen ids.
 */
export type RepoChoice = 'auto' | string[];

/** How Auto (or a pick) settled on the repositories a run read. */
export type RepoResolution = 'picked' | 'key' | 'mapping' | 'project' | 'none';

/** The last path segment of a folder (`/src/storefront/` → `storefront`). */
export function folderName(folder: string): string {
  const parts = folder.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? folder;
}

/**
 * The stored `repos` preference as repositories: one per folder, serving every
 * project that pointed to it; names made unique.
 */
export function repositoriesFromRepoMap(map: RepoMap): Repository[] {
  const byPath = new Map<string, Repository>();
  for (const [project, folder] of Object.entries(map)) {
    const found = byPath.get(folder);
    if (found) {
      found.projects.push(project);
      continue;
    }
    byPath.set(folder, {
      id: `repo-${project.toLowerCase()}`,
      name: folderName(folder),
      path: folder,
      projects: [project],
      components: [],
      labels: [],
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
   * recipe (`issue`, `comments`, `fields`, `epic`); for its sources line.
   */
  reads?: ('issue' | 'comments' | 'fields' | 'epic')[];
  model: string;
  ms: number;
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
  /** The conversation's issue, if it has one. */
  issueKey?: string;
  /** The recipe it runs, if any (a follow-up in plain words has none). */
  recipeId?: string;
  /** That recipe's name when the turn started ("Test instructions"). */
  recipeName?: string;
  /** Whether its answer carries a draft (the recipe targets a comment, the description or a field). */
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
  /** The message it wrote (done, failed with the reason, or its repository question while waiting). */
  messageId?: string;
  /** Why it failed, in words for the user. */
  error?: string;
  /**
   * What would fix a failure: a model or a repository in Settings › Model;
   * `no-change`: a rule's recipe that reads code, and no branch or commit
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
    if (turn.state === 'waiting') return 'needsYou';
    if (turn.state === 'queued' || turn.state === 'running') answering = true;
  }
  if (answering) return 'answering';
  return hasDraft ? 'needsYou' : null;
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
