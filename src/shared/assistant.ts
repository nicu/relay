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

/** Jira project key → a local folder holding its code (preference `repos`). */
export type RepoMap = Record<string, string>;

/** A linked folder's state, checked on demand. */
export type RepoStatus = 'ok' | 'not-git' | 'missing';

/** What the Assistant can draft. */
export type AssistantJob = 'testInstructions';

export const ASSISTANT_JOBS: Record<AssistantJob, string> = {
  testInstructions: 'Test instructions',
};

/** What a draft rests on, shown with it. */
export interface DraftBasis {
  /** The branch it read, when one was found for the issue's key. */
  branch?: string;
  /** Files it read, repo-relative. */
  files: string[];
  model: string;
  ms: number;
}

/** One run, as every window sees it (store `assistant.runs`). */
export interface AssistantRun {
  id: string;
  issueKey: string;
  job: AssistantJob;
  state: 'running' | 'done' | 'failed' | 'cancelled';
  startedAt: number;
  /** When it finished (done, failed or cancelled). */
  endedAt?: number;
  /** What it's doing, newest last ("Reading branch PAY-776…"). */
  steps: string[];
  /** The draft, once done: Markdown. */
  text?: string;
  basis?: DraftBasis;
  /** Why it failed, in words for the user. */
  error?: string;
  /** What would fix a failure: a model or a repository in Settings › Model. */
  reason?: 'no-model' | 'no-repo';
}

/** The newest run for an issue that isn't cancelled; a cancelled newest one hides it. */
export function latestRunFor(
  runs: Record<string, AssistantRun> | undefined,
  issueKey: string,
): AssistantRun | null {
  let latest: AssistantRun | null = null;
  for (const run of Object.values(runs ?? {})) {
    if (run.issueKey !== issueKey) continue;
    if (!latest || run.startedAt > latest.startedAt) latest = run;
  }
  return latest && latest.state !== 'cancelled' ? latest : null;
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
