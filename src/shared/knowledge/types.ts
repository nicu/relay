// Product knowledge's contract (docs/plans/product-knowledge.md): what
// sources put in the log, what extractors make of it, what the user
// corrects, and what a projection holds. Everything past the log is
// rebuilt from it, so the same log, extractors and corrections always
// give the same knowledge.

/** Where an item came from. Mail, Teams and Google Docs join later. */
export type SourceKind = 'jira' | 'git' | 'gdocs' | 'mail' | 'teams';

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

/** The state a passage's status is decided from (`passageStatus`). */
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

/** What a passage says about the product, from where it lives (plan §4.2). */
export type PassageStatus =
  | 'shipped'
  | 'pending'
  | 'planned'
  | 'rejected'
  | 'discussed'
  | 'does';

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

// ── Concepts ─────────────────────────────────────────────────────────

/** Where a concept was seen. */
export type ConceptOrigin =
  | 'component'
  | 'label'
  | 'epic'
  | 'phrase'
  | 'identifier'
  | 'folder'
  | 'user';

/** A name an extractor saw that may be a concept. */
export interface ConceptCandidate {
  name: string;
  origin: ConceptOrigin;
  /** A code path it owns, for `folder` and `identifier`: `relay-web:src/checkout/threeds/**`. */
  path?: string;
}

export type ConceptState = 'proposed' | 'accepted' | 'rejected';

export interface Concept {
  /** `concept:` and its first name's key; kept through renames. */
  id: string;
  name: string;
  aliases: string[];
  parents: string[];
  paths: string[];
  state: ConceptState;
  /** Every origin it was seen with, sorted. */
  origins: ConceptOrigin[];
  /** Items that proposed it, sorted, at most a few. */
  seenIn: string[];
}

/** What passage extractors match text against. */
export interface Glossary {
  concepts: readonly Concept[];
  /** The concept a name or alias means, by `conceptKey`. */
  byTerm(term: string): Concept | undefined;
}

// ── Statements and code evidence ─────────────────────────────────────

export type Modality = 'must' | 'should' | 'will' | 'does' | 'may';

export interface Quantity {
  value: number;
  /** As written, normalised: `day`, `%`, `s`, `ms`. Empty for a bare number. */
  unit: string;
  text: string;
}

export interface Mention {
  passageId: string;
  conceptId: string;
  start: number;
  end: number;
}

/** A statement as an extractor yields it. */
export interface StatementDraft {
  /** The sentence verbatim, and where it is in the passage. */
  sentence: string;
  start: number;
  end: number;
  kind: 'behaviour' | 'decision' | 'scenario';
  modality: Modality;
  /** False when negated (`no`, `never`, `not`, an _Out of scope_ heading). */
  positive: boolean;
  /** Behaviour words, lemmatised: `send`, `charge`, `redirect`. */
  behaviour: string[];
  quantities: Quantity[];
  concepts: { conceptId: string; role: 'subject' | 'object' }[];
}

export interface Statement extends StatementDraft {
  id: string;
  passageId: string;
}

export type CodeEvidenceKind = 'call' | 'value' | 'guard' | 'template';

export interface CodeEvidenceDraft {
  repo: string;
  /** `HEAD` or a tag. */
  rev: string;
  path: string;
  line: number;
  /** The enclosing symbol: `TravelProtectionService.complete`. */
  symbol: string | null;
  kind: CodeEvidenceKind;
  /** What it shows: the callee, the value, the flag's name, the template's name. */
  detail: string;
  /** For `value`: the literal, as JSON. */
  value?: string;
  conceptIds: string[];
}

export interface CodeEvidence extends CodeEvidenceDraft {
  id: string;
  itemId: string;
}

// ── Extractors ───────────────────────────────────────────────────────

/** What an item extractor may yield. */
export interface ItemOutput {
  passages?: PassageDraft[];
  candidates?: ConceptCandidate[];
  code?: Omit<CodeEvidenceDraft, 'conceptIds'>[];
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

export interface PassageOutput {
  mentions?: Omit<Mention, 'passageId'>[];
  statements?: StatementDraft[];
}

/** Reads one passage against the glossary. Pure, as an item extractor. */
export interface PassageExtractor {
  id: string;
  version: number;
  extract(passage: Passage, glossary: Glossary): PassageOutput;
}

/** Ties code evidence to concepts, once the glossary is known. Pure. */
export interface CodeLinker {
  id: string;
  version: number;
  concepts(
    code: Omit<CodeEvidenceDraft, 'conceptIds'>,
    glossary: Glossary,
  ): string[];
}

export interface Extractors {
  items: readonly ItemExtractor[];
  passages: readonly PassageExtractor[];
  code: readonly CodeLinker[];
}

// ── Corrections ──────────────────────────────────────────────────────

/** Where a statement or code line is, independent of generated ids. */
export interface EvidenceLocator {
  itemId: string;
  locator: string;
  /** A statement's sentence, or a code line's detail: what it says. */
  text: string;
}

/**
 * What the user changed. Keyed by concept ids (`concept:3ds`, made from a
 * name, kept through renames) and evidence locators, never by hashed ids,
 * so a correction outlives an extractor upgrade.
 */
export type CorrectionBody =
  | { kind: 'concept.add'; name: string }
  | { kind: 'concept.accept'; concept: string }
  | { kind: 'concept.reject'; concept: string }
  | { kind: 'concept.rename'; concept: string; name: string }
  | { kind: 'concept.alias'; concept: string; alias: string; remove?: boolean }
  | {
      kind: 'concept.parent';
      concept: string;
      parent: string;
      remove?: boolean;
    }
  | { kind: 'concept.path'; concept: string; path: string; remove?: boolean }
  | { kind: 'concept.merge'; from: string; into: string }
  | {
      kind: 'conflict';
      a: EvidenceLocator;
      b: EvidenceLocator;
      decision: 'confirmed' | 'dismissed';
      /** When resolved: which side is right. */
      right?: 'a' | 'b';
    }
  | {
      kind: 'answer';
      question: string;
      /** The answer as the user put it. */
      text: string;
      concepts: string[];
      /** Who or what it rests on: "Sofia confirmed in Teams". */
      source: string;
      status: 'shipped' | 'planned' | 'rejected';
    };

export interface Correction {
  id: string;
  /** Epoch ms; corrections apply in this order. */
  at: number;
  /** Who made it: an IdentityRef's value, or `relay` for confirmations Relay asked for. */
  by: string;
  body: CorrectionBody;
}

// ── The projection ───────────────────────────────────────────────────

/** Everything the log, extractors and corrections give. Sorted by id. */
export interface KnowledgeSet {
  concepts: Concept[];
  passages: Passage[];
  mentions: Mention[];
  statements: Statement[];
  code: CodeEvidence[];
}

/** What a projection was made from, to tell whether it's current. */
export interface ProjectionInputs {
  logHash: string;
  extractorsHash: string;
  correctionsHash: string;
}
