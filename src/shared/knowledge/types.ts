// Product knowledge's contract (docs/plans/product-knowledge.md): what
// sources put in the log, and what an index run makes of it (passages for
// search). Everything past the log is rebuilt from it, so the same log and
// extractors always give the same index; links are read from the log.

/** Where an item came from. Mail, Teams and Google Docs join later. */
export type SourceKind = 'jira' | 'git' | 'gdocs' | 'mail' | 'teams' | 'web';

/** Someone as a source names them, before people are merged. */
export interface IdentityRef {
  kind: 'jira' | 'email' | 'git';
  /** A Jira accountId, an address, a commit email. */
  value: string;
  name?: string;
}

/** Jira's status categories, by key. */
export type StatusCategory = 'new' | 'indeterminate' | 'done';

/** An issue as the log keeps it: only what knowledge reads. */
export interface JiraIssueContent {
  key: string;
  project: string;
  summary: string;
  issueType: string;
  status: { name: string; category: StatusCategory };
  /** Its resolution's name (`Done`, `Won't Do`), when resolved. */
  resolution: string | null;
  /** Fix version names. */
  fixVersions: string[];
  components: string[];
  labels: string[];
  epicKey: string | null;
  /** The description as ADF, or null when empty. */
  description: unknown;
}

export interface JiraCommentContent {
  issueKey: string;
  /** The body as ADF. */
  body: unknown;
}

export interface JiraVersionContent {
  project: string;
  name: string;
  /** `YYYY-MM-DD`, when set. */
  releaseDate: string | null;
  released: boolean;
}

export interface JiraComponentContent {
  project: string;
  name: string;
  lead: IdentityRef | null;
}

/**
 * An issue's changes to the fields knowledge follows (status, resolution,
 * fix versions, components, labels), from Jira's changelog, oldest first:
 * how plans moved ("2.4.0 → 2.5.0 on Oct 2").
 */
export interface JiraChangelogContent {
  issueKey: string;
  entries: {
    /** Jira's history id. */
    id: string;
    at: number;
    author: IdentityRef | null;
    field: 'status' | 'resolution' | 'Fix Version' | 'Component' | 'labels';
    from: string | null;
    to: string | null;
  }[];
}

export interface GitCommitContent {
  repo: string;
  sha: string;
  /** First parent first; a merge has more than one. */
  parents: string[];
  subject: string;
  body: string;
  /** Whether the default branch contains it (merged), as opposed to only a branch. */
  mainline: boolean;
  /** The first release tag that contains it, by tag date; null: none yet. */
  firstTag: string | null;
  files: { path: string; change: 'A' | 'M' | 'D' | 'R'; from?: string }[];
}

export interface GitTagContent {
  repo: string;
  name: string;
  sha: string;
}

/**
 * One file as a revision holds it: at HEAD of the default branch, or at a
 * release tag (only the files that changed since the release before, so
 * history of what the code did is there without copying every file per
 * tag). Only files knowledge reads: code, config, docs, within a size cap.
 */
export interface GitFileContent {
  repo: string;
  /** `HEAD` or a tag's name. */
  rev: string;
  path: string;
  /** The blob's sha: equal blobs parse the same, so parsing is cached by it. */
  blob: string;
  text: string;
  /**
   * Gone from HEAD (or no longer read): the file's last version, with empty
   * text and blob. Absent otherwise.
   */
  deleted?: boolean;
}

/** Every path at a repository's default branch tip: whether a file is still there. */
export interface GitTreeContent {
  repo: string;
  paths: string[];
}

/**
 * A doc's snapshot (docs/plans/doc-sources.md): a web page, a Jira
 * attachment or a local file a project, epic or issue lists, as Markdown,
 * redacted. Its item id is `doc:<url>`; a new version only when the text
 * changes.
 */
export interface DocPageContent {
  /** The doc's id: its address as `normalizeDocUrl` gives it. */
  url: string;
  title: string;
  /** Markdown (a page's readable part), secrets redacted. */
  text: string;
  /** `stableHash` of `text`. */
  contentHash: string;
}

/**
 * A repository's branches and pre-release tags as last read
 * (`git:<repo>#refs`, docs/plans/git-status.md): which branch work sits
 * where, and what a release candidate holds, for release readiness and the
 * git rule conditions. Only branches other than the base ones.
 */
export interface GitRefsContent {
  repo: string;
  /** The default branch's name (`main`). */
  base: string;
  branches: GitBranchRef[];
  /**
   * The newest pre-release tag (`v2.4.0-rc2`) of each release not tagged
   * yet, with the commits it holds that no release tag does.
   */
  candidates: GitCandidateTag[];
}

/** One branch, local or only on a remote, as git last showed it. */
export interface GitBranchRef {
  /** Without `refs/heads/` or the remote: `nw-210-vault`. */
  name: string;
  /** Only on a remote (`origin/…`): no local branch of that name. */
  remote: boolean;
  sha: string;
  /** Its tip's commit date (epoch ms). */
  at: number;
  /** Its tip is an ancestor of the default branch. */
  merged: boolean;
  /** Its upstream is gone (`[gone]`): the remote deleted it. */
  gone: boolean;
  /** Its own commits, not on the default branch, newest first (at most 50). */
  commits: GitBranchCommit[];
}

export interface GitBranchCommit {
  sha: string;
  subject: string;
  at: number;
  author: IdentityRef | null;
}

export interface GitCandidateTag {
  name: string;
  /** The release it leads to, as `releaseName` reads it (`2.4.0`). */
  release: string;
  sha: string;
  at: number;
  /** Its commits no release tag holds, newest first. */
  commits: string[];
}

/** What each kind of item holds. */
export interface ItemContentMap {
  'jira.issue': JiraIssueContent;
  'jira.comment': JiraCommentContent;
  'jira.changelog': JiraChangelogContent;
  'jira.version': JiraVersionContent;
  'jira.component': JiraComponentContent;
  'git.commit': GitCommitContent;
  'git.tag': GitTagContent;
  'git.file': GitFileContent;
  'git.tree': GitTreeContent;
  'doc.page': DocPageContent;
  'git.refs': GitRefsContent;
}

export type ItemKind = keyof ItemContentMap;

/**
 * One thing a source holds, as ingested. Its id is stable and source-scoped
 * (`jira:PAY-7`, `jira:PAY-7#comment/10012`, `jira:PAY-7#changelog`,
 * `jira:version/PAY/2.3.0`, `jira:component/PAY/Checkout`,
 * `git:relay-web@b72a910`, `git:relay-web#tag/v2.3.0`,
 * `git:relay-web#HEAD/src/checkout/redirect.ts`,
 * `git:relay-web#v2.3.0/src/checkout/redirect.ts`). The log keeps every
 * version of it; the projection reads the latest.
 */
export type SourceItem = {
  [K in ItemKind]: {
    id: string;
    source: SourceKind;
    kind: K;
    /** When it happened in the source (epoch ms). */
    occurredAt: number;
    author: IdentityRef | null;
    content: ItemContentMap[K];
  };
}[ItemKind];

export type ItemOf<K extends ItemKind> = Extract<SourceItem, { kind: K }>;

// ── Passages ──────────────────────────────────────────────────────────

/** What a passage is, which decides how much it says. */
export type PassageKind =
  | 'summary'
  | 'spec' // an issue's description
  | 'comment'
  | 'commit'
  | 'doc' // a Markdown file in a repository
  | 'code-comment';

/** A passage as an extractor yields it; the projection gives it an id and context. */
export interface PassageDraft {
  /** Where in its item, stable across re-extraction: `description/p3`, `body`, `README.md#install`. */
  locator: string;
  kind: PassageKind;
  /** The headings it sits under, outermost first (`['Acceptance criteria']`). */
  headingPath: string[];
  text: string;
  author: IdentityRef | null;
  writtenAt: number;
  /** The issue whose state it carries: its own, or the one a comment is on. */
  issueKey?: string;
  /** The commit whose release it carries. */
  commit?: { repo: string; sha: string };
}

/** The issue or commit a passage belongs to, and their state. */
export interface PassageContext {
  issue?: {
    key: string;
    category: StatusCategory;
    resolution: string | null;
    fixVersions: string[];
    project: string;
  };
  commit?: { repo: string; sha: string; mainline: boolean };
}

export interface Passage extends Omit<PassageDraft, 'issueKey' | 'commit'> {
  id: string;
  itemId: string;
  context: PassageContext;
}

// ── Releases ─────────────────────────────────────────────────────────

export interface Release {
  /** `release:PAY/2.3.0`. */
  id: string;
  project: string;
  /** Normalised: `v2.3.0` and `release-2.3.0` are `2.3.0`. */
  name: string;
  /** `YYYY-MM-DD`, when known. */
  date: string | null;
  released: boolean;
}

/** How releases are looked up while deciding status. */
export interface ReleaseIndex {
  version(project: string, name: string): Release | undefined;
  /** The first release containing a commit, if any contains it yet. */
  ofCommit(repo: string, sha: string): Release | undefined;
  /** Whether a repository ships in releases (has tags matched to releases), or on merge. */
  releases(repo: string): boolean;
}

// ── Extractors ───────────────────────────────────────────────────────

/** What an item extractor yields: the item's passages, for search. */
export interface ItemOutput {
  passages?: PassageDraft[];
}

/**
 * Reads one item. Pure: no clock, no network, no storage, nothing but its
 * arguments; the same item gives the same output. Bump `version` whenever
 * the output for some input changes.
 */
export interface ItemExtractor {
  id: string;
  version: number;
  kinds: readonly ItemKind[];
  extract(item: SourceItem): ItemOutput;
}

export interface Extractors {
  items: readonly ItemExtractor[];
}

// ── The index ────────────────────────────────────────────────────────

/** What an index run makes from the log: its passages, sorted by id. */
export interface KnowledgeSet {
  passages: Passage[];
}

/** What an index was made from, to tell whether it's current. */
export interface ProjectionInputs {
  logHash: string;
  extractorsHash: string;
}
