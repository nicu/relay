// Text analysis (docs/plans/text-analysis.md): whether a text asks something
// of the user, how urgent it is, its tone, when it's due, its keywords, main
// sentences and references, each with the words that made it so. Plain data,
// shared by main (ingest, cache, rules) and the renderer (chips, evidence).

/** Bumped whenever lexicons or scoring change, so cached results are redone. */
export const ANALYZER_VERSION = 5;

/** Characters read at most; the rest is cut (noted in `cleaned.cut`). */
export const MAX_TEXT = 50_000;

export type TextKind = 'mail' | 'comment' | 'description';

/** How numeric dates read: `3/11` is 3 November (dmy) or March 11 (mdy). */
export type DateOrder = 'dmy' | 'mdy';

export interface AnalysisInput {
  kind: TextKind;
  /** Plain text: mail reduced by the email source, Jira through adfText. */
  text: string;
  /** A mail's subject, an issue's summary. */
  subject?: string;
  /** Epoch ms; dates and deadlines resolve against it. */
  sentAt: number;
  /** The user's IANA zone (Settings › Region); days are local to it. */
  timeZone: string;
  /** Weekdays that count for `in 2 working days`, 0 = Sunday. */
  workingDays: number[];
  dateOrder: DateOrder;
  me: { names: string[]; emails: string[]; accountId?: string };
  /** How the source reached the user. */
  addressedToMe?: 'to' | 'cc' | 'bcc' | 'mention';
}

/** A name the site knows, with the id a reference points at. */
export interface Named {
  id: string;
  name: string;
}

/** What the site knows, built in main from SQLite and passed in. */
export interface Vocabulary {
  /** The site's project keys (`PAY`); a key of any other is no reference. */
  projectKeys: string[];
  /** The Jira host (`acme.atlassian.net`), for `/browse/PAY-1` links. */
  host?: string;
  /** Epic summaries; the id is the epic's key. */
  epics: Named[];
  components: Named[];
  labels: Named[];
  versions: Named[];
  /** Lower-case word → how many corpus documents hold it. */
  documentFrequency: Record<string, number>;
  /** Documents in the corpus (issue summaries and descriptions). */
  documentCount: number;
  /** Changes whenever any of the above does; references are redone then. */
  hash: string;
}

export const EMPTY_VOCABULARY: Vocabulary = {
  projectKeys: [],
  epics: [],
  components: [],
  labels: [],
  versions: [],
  documentFrequency: {},
  documentCount: 0,
  hash: '',
};

/**
 * Words of the text: `[start, end)` into the cleaned text, or into the
 * subject when `inSubject`.
 */
export interface Span {
  start: number;
  end: number;
  text: string;
  inSubject?: true;
}

/** A signal's value, how strongly the text leaned to it, and why. */
export interface Signal<T> {
  value: T;
  score: number;
  evidence: Span[];
}

/** A day (`YYYY-MM-DD`, local to the user), maybe a time (`HH:MM`). */
export interface FoundDate {
  day: string;
  time?: string;
  evidence: Span;
}

export type ReferenceKind =
  | 'issue'
  | 'epic'
  | 'component'
  | 'label'
  | 'version';

/**
 * What the text is about: 1 exact (a key, a link), 2 named (a name found
 * as a phrase), 3 similar (found by search in main). Only tier 1 links on
 * its own; the others are suggestions.
 */
export interface Reference {
  kind: ReferenceKind;
  /** An issue's or epic's key, else the component's, label's or version's id. */
  id: string;
  tier: 1 | 2 | 3;
  score: number;
  evidence: Span;
}

export type ActionValue = 'yes' | 'no' | 'unknown';
export type UrgencyValue = 'high' | 'medium' | 'low' | 'unknown';
export type ToneValue = 'negative' | 'neutral' | 'positive' | 'unknown';

export interface Analysis {
  version: number;
  actionRequired: Signal<ActionValue>;
  urgency: Signal<UrgencyValue>;
  tone: Signal<ToneValue>;
  /** The earliest date with a deadline cue (`by`, `due`, `EOD`…). */
  due?: FoundDate;
  /** Every date found, in text order. */
  dates: FoundDate[];
  /** At most 10, best first, 1 to 3 words; scores relative to the best. */
  keywords: { text: string; score: number }[];
  /** 2 or 3 sentences, verbatim, in text order. */
  mainIdeas: Span[];
  references: Reference[];
  cleaned: { length: number; cut: boolean; quotedDropped: boolean };
}

/**
 * The only shape the Assistant and MCP ever get (docs/plans/email.md › The
 * LLM boundary): values, scores, days and ids, never the words of the text.
 * Keywords are the one exception the plan allows.
 */
export interface MailFacts {
  version: number;
  actionRequired: { value: ActionValue; score: number };
  urgency: { value: UrgencyValue; score: number };
  tone: { value: ToneValue; score: number };
  due?: { day: string; time?: string };
  dates: { day: string; time?: string }[];
  keywords: { text: string; score: number }[];
  references: {
    kind: ReferenceKind;
    id: string;
    tier: 1 | 2 | 3;
    score: number;
  }[];
  senderDomain?: string;
}
