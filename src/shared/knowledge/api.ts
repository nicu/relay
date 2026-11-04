// What product knowledge shows (docs/plans/product-knowledge.md §5, §8):
// the shapes its queries return to the window, MCP and later agents. Built
// in main from the projection; every quote is verbatim and every claim
// points at its source.

import type {
  CodeEvidenceKind,
  ConceptOrigin,
  ConceptState,
  EvidenceLocator,
  Modality,
  PassageStatus,
  Quantity,
} from './types';

/** Where something came from, enough to name it and open it. */
export interface SourceRef {
  kind: 'issue' | 'comment' | 'commit' | 'doc' | 'code' | 'recorded';
  /** `TRV-52 · Acceptance criteria`, `9c1d2e0 · relay-web`, `redirect.ts:12`. */
  label: string;
  issueKey?: string;
  /** A Jira comment's id, to open it on its issue. */
  commentId?: string;
  repo?: string;
  sha?: string;
  path?: string;
  line?: number;
}

export interface ReleaseRef {
  name: string;
  /** `YYYY-MM-DD`, when known. */
  date: string | null;
  released: boolean;
}

/** One statement, as lists and answers show it. */
export interface StatementView {
  id: string;
  sentence: string;
  status: PassageStatus;
  modality: Modality;
  positive: boolean;
  quantities: Quantity[];
  kind: 'behaviour' | 'decision' | 'scenario';
  conceptIds: string[];
  source: SourceRef;
  author: string | null;
  /** When it took effect: its release's date, else when it was written (epoch ms). */
  at: number;
  release: ReleaseRef | null;
  /** The statement that replaced it for "now", if one did. */
  supersededBy: string | null;
}

/** One piece of code evidence, as lists and answers show it. */
export interface CodeView {
  id: string;
  kind: CodeEvidenceKind;
  /** What it shows: `calls sendPaymentReceipt()`, `brands = [visa, mastercard, amex]`, `behind flag checkout.newFlow`. */
  text: string;
  repo: string;
  rev: string;
  path: string;
  line: number;
  symbol: string | null;
  conceptIds: string[];
  source: SourceRef;
}

export type ConceptCounts = Record<
  'shipped' | 'pending' | 'planned' | 'rejected' | 'discussed' | 'does',
  number
> & { code: number; conflicts: number };

export interface ConceptSummary {
  id: string;
  name: string;
  aliases: string[];
  parents: string[];
  state: ConceptState;
  origins: ConceptOrigin[];
  /** The code paths it owns (`relay-web:src/checkout/threeds/**`), for the Glossary. */
  paths?: string[];
  counts: ConceptCounts;
  /** The newest statement's time (epoch ms), for "changed lately". */
  changedAt: number | null;
}

/** A concept's page, its Now tab (plan §8). */
export interface ConceptPage {
  concept: ConceptSummary & { paths: string[] };
  /** Current statements, grouped in this order, each group newest first. */
  now: {
    status: 'shipped' | 'pending' | 'planned';
    statements: StatementView[];
  }[];
  code: CodeView[];
  conflicts: ConflictView[];
}

/** One line of a concept's History. */
export interface HistoryChange {
  kind: 'added' | 'changed' | 'ended' | 'planned' | 'moved' | 'rejected';
  text: string;
  /** For `changed` and `moved`: what it was. */
  before?: string;
  statementId?: string;
  source: SourceRef;
}

/** A concept's History tab, or one release across concepts. */
export interface ConceptHistory {
  groups: {
    /** `2.3.0`, or a month (`2026-09`) where there are no releases. */
    label: string;
    release: ReleaseRef | null;
    changes: HistoryChange[];
  }[];
}

/** One piece of evidence in an answer, numbered for citation. */
export interface Cited {
  n: number;
  kind: 'statement' | 'passage' | 'code' | 'recorded';
  id: string;
  status: PassageStatus | 'recorded';
  quote: string;
  /** Words in `quote` that matched the question: [start, end) pairs. */
  highlight: [number, number][];
  source: SourceRef;
  author: string | null;
  at: number;
  release: ReleaseRef | null;
  /**
   * Where it is, independent of generated ids: what a correction about it
   * (a conflict confirmed or dismissed) keys on.
   */
  locator?: EvidenceLocator;
}

export type EvidenceGroup =
  | 'code'
  | 'spec'
  | 'decisions'
  | 'planned'
  | 'discussed'
  | 'recorded';

export type AnswerResult =
  | 'answered'
  | 'conflicting'
  | 'evidence-only'
  | 'no-evidence';

export type QuestionKind =
  | 'does' // how does it work, does it…
  | 'should' // should it, what's the requirement
  | 'which' // which brands, which cards
  | 'when' // when did it change
  | 'who' // who knows, who decided
  | 'changes' // what changed since / in a release
  | 'about' // what do we know about X
  | 'why'; // not answerable deterministically

/** How Relay read a question: shown as chips, editable (plan §5). */
export interface QuestionReading {
  kind: QuestionKind;
  concepts: { id: string; name: string }[];
  /** Behaviour words found (`send`, `email`, `receipt`). */
  words: string[];
  /** As of a date (`YYYY-MM-DD`) or a release name; absent: now. */
  asOf?: string;
  /** Changes since a date or release. */
  since?: string;
  /** A term two concepts fit equally: the window asks, never guesses. */
  ambiguous?: { term: string; choices: { id: string; name: string }[] };
}

export interface ConflictView {
  id: string;
  state: 'proposed' | 'confirmed' | 'dismissed' | 'resolved';
  /** `14 days vs 30`, `says no email; code sends one`, `rolled out; still behind a flag`. */
  reason: string;
  a: Cited;
  b: Cited;
  conceptIds: string[];
  /** When resolved: the side the user said is right. */
  right?: 'a' | 'b';
  /** Each side's locator: what a `conflict` correction (confirm, dismiss, resolve) names. */
  locators?: { a: EvidenceLocator; b: EvidenceLocator };
}

/** An answer (plan §5). The same evidence always gives the same answer and id. */
export interface Answer {
  /** A hash of the evidence ids and the template version. */
  id: string;
  question: string;
  reading: QuestionReading;
  result: AnswerResult;
  /** Sentences of the lead line, only when `answered` or `conflicting`; each cites. */
  lead: { text: string; cites: number[] }[];
  groups: { group: EvidenceGroup; items: Cited[] }[];
  /** When statements changed: oldest first. */
  timeline: { label: string; text: string; cites: number[] }[];
  conflicts: ConflictView[];
  /** What was searched, said on every answer and essential on `no-evidence`. */
  searched: {
    projects: string[];
    issues: number;
    repos: { name: string; rev: string }[];
    passages: number;
  };
  /** The nearest evidence when nothing answers. */
  closest: Cited[];
  /** Why only an agent could answer this (`why` questions), when so. */
  needsAgent?: string;
}

/** One piece of evidence opened in the side panel (plan §8). */
export interface EvidenceDetail {
  statement: StatementView | null;
  code: CodeView | null;
  /** The passage it sits in, whole, with the statement's span. */
  passage: {
    text: string;
    headingPath: string[];
    span: [number, number] | null;
  } | null;
  supersedes: StatementView[];
  supersededBy: StatementView | null;
  conflicts: ConflictView[];
  concepts: { id: string; name: string }[];
}

/** Indexing as the sync indicator and Product page show it. */
export interface KnowledgeStatus {
  phase: 'idle' | 'jira' | 'git' | 'indexing' | 'error';
  /** `Reading relay-web · 1,240 of 3,900 commits`. */
  label: string | null;
  done: number;
  total: number;
  lastRunAt: number | null;
  counts: {
    concepts: number;
    passages: number;
    statements: number;
    code: number;
  } | null;
  error: string | null;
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
