// What product knowledge shows (docs/plans/product-knowledge.md): the shapes
// its queries return to the window, MCP and agents. Every link comes from
// Jira or git and names its source; every quote is verbatim.

import type { StatusCategory } from './types';

/** Where something came from, enough to name it and open it. */
export interface SourceRef {
  kind: 'issue' | 'comment' | 'commit' | 'doc' | 'release';
  /** `TRV-52 · Acceptance criteria`, `9c1d2e0 · relay-web`, `payments.md · 3DS`. */
  label: string;
  issueKey?: string;
  /** A Jira comment's id, to open it on its issue. */
  commentId?: string;
  repo?: string;
  sha?: string;
  path?: string;
  /** A doc snapshot's address (docs/plans/doc-sources.md): opens in the browser. */
  url?: string;
}

export interface ReleaseRef {
  name: string;
  /** `YYYY-MM-DD`, when known. */
  date: string | null;
  released: boolean;
}

/** Indexing as the sync indicator and Product page show it. */
export interface KnowledgeStatus {
  phase: 'idle' | 'jira' | 'git' | 'indexing' | 'error';
  /** `Reading relay-web · 1,240 of 3,900 commits`. */
  label: string | null;
  done: number;
  total: number;
  lastRunAt: number | null;
  /** What the last run indexed for search. */
  counts: { passages: number } | null;
  error: string | null;
  /**
   * Search by meaning (docs/plans/hybrid-search.md): the embedding model in
   * use and how many of the passages it has read; null without one.
   */
  meaning?: { model: string; embedded: number; total: number } | null;
}

export const KNOWLEDGE_IDLE: KnowledgeStatus = {
  phase: 'idle',
  label: null,
  done: 0,
  total: 0,
  lastRunAt: null,
  counts: null,
  error: null,
};

// ── Links (links.ts): what Jira and git prove ───────────────────────

/** An issue as links name it. */
export interface IssueRef {
  key: string;
  summary: string;
  type: string;
  status: string;
  category: StatusCategory;
}

/** A commit that names an issue's key. */
export interface CommitRef {
  repo: string;
  sha: string;
  subject: string;
  at: number;
  author: string | null;
  /** On the default branch; else only on a branch. */
  merged: boolean;
  /** The first release that holds it. */
  release: ReleaseRef | null;
  /** The issues its message names. */
  keys: string[];
  /** How many files it changed. */
  files: number;
}

/** A file the commits changed. */
export interface FileRef {
  repo: string;
  path: string;
  /** How many of the commits changed it. */
  commits: number;
  lastAt: number;
  /** Still at HEAD (read there). */
  current: boolean;
  /** How many issues' commits changed it, all told. */
  issues: number;
}

/** An issue related by evidence, and the evidence. */
export interface RelatedIssue {
  issue: IssueRef;
  /**
   * `names`: this issue names it; `named-by`: it names this one; `files`:
   * their commits changed the same files.
   */
  why: ('names' | 'named-by' | 'files')[];
  /** Files both changed, for `files`. */
  files: number;
}

/** An issue's code (the issue page's Code section, `knowledge_issue_code`). */
export interface IssueCode {
  issue: IssueRef;
  commits: CommitRef[];
  files: FileRef[];
  releases: ReleaseRef[];
  related: RelatedIssue[];
  /** The repositories read, to say where commits were looked for. */
  repos: string[];
  /** An epic's issues whose commits count too; 0 for any other issue. */
  children: number;
}

/** What changed a file or folder. */
export interface CodeIssues {
  repo: string | null;
  path: string;
  commits: CommitRef[];
  issues: { issue: IssueRef; commits: number }[];
}

export type TopicKind = 'epic' | 'component' | 'label';

export interface Topic {
  /** `epic:PAY-1`, `component:PAY/Checkout`, `label:payments`. */
  id: string;
  kind: TopicKind;
  name: string;
  issues: number;
  /** Commits naming its issues. */
  commits: number;
  lastAt: number;
}

export interface TimelineEntry {
  at: number;
  kind: 'created' | 'status' | 'reopened' | 'version' | 'commit' | 'release';
  issueKey?: string;
  text: string;
  source: SourceRef;
}

export interface TopicPage {
  topic: Topic;
  issues: { issue: IssueRef; commits: number }[];
  files: FileRef[];
  releases: ReleaseRef[];
  timeline: TimelineEntry[];
}

/** A passage that matched a search, with where it came from. */
export interface SearchHit {
  id: string;
  kind: 'summary' | 'spec' | 'comment' | 'commit' | 'doc' | 'code-comment';
  quote: string;
  /** Words in `quote` that matched: [start, end) pairs. */
  highlight: [number, number][];
  source: SourceRef;
  at: number;
  issue: IssueRef | null;
  /**
   * How it was found (docs/plans/hybrid-search.md): by its words, by its
   * meaning (an embedding model is on this computer), or both. Left out by
   * a search by words alone.
   */
  match?: 'words' | 'meaning' | 'both';
}

/** Search (`knowledge_search`): passages, and files whose path matched. */
export interface SearchResult {
  hits: SearchHit[];
  files: FileRef[];
}

/**
 * A doc passage search found (`docs_search`, docs/plans/doc-sources.md):
 * verbatim, under its headings, with its doc and when that version was
 * fetched.
 */
export interface DocSearchHit {
  /** The doc's id (`docs_read`'s `docId`): its address. */
  docId: string;
  title: string;
  /** The headings it's under, outermost first. */
  headingPath: string[];
  /** The heading's anchor, for `docs_read`'s `section`. */
  section: string | null;
  quote: string;
  /** When the version it's from was fetched (epoch ms). */
  fetchedAt: number;
}

/** Who committed to some issues' files (`fileAuthors`). */
export interface FileAuthors {
  /** How many files were counted. */
  files: number;
  /** Most commits first. */
  authors: {
    name: string | null;
    email: string | null;
    commits: number;
    /** Their newest commit there, epoch ms. */
    lastAt: number;
    /** The file they changed most of those (its path), and how often. */
    topFile: string;
    topFileCommits: number;
  }[];
}

/** An author's newest commit anywhere in the log. */
export interface AuthorLastCommit {
  name: string | null;
  email: string | null;
  at: number;
}
