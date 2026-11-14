// Triage suggestions (docs/plans/triage-suggestions.md): what the stored
// record says about picking up an issue (its epic, who should have it,
// issues with the same words), each with the evidence that makes it. Every
// suggestion is a count over records; nothing is read from what sentences
// mean. Weak evidence shows nothing: a suggestion needs a direct link, or
// two separate sources agreeing, and sources that disagree cancel out.
// Pure: main, MCP and tests compute it the same way.

import type { Evidence } from '../evidence';
import type { Issue, Person, StatusCategory } from '../data/models';
import type { PersonCommits } from '../code-authors';

export type TriageKind = 'epic' | 'assignee' | 'sameWords';

export const TRIAGE_KINDS: readonly TriageKind[] = [
  'epic',
  'assignee',
  'sameWords',
];

export const isTriageKind = (value: unknown): value is TriageKind =>
  typeof value === 'string' && (TRIAGE_KINDS as string[]).includes(value);

/** One suggestion: a value and the records that make it. */
export interface TriageSuggestion {
  kind: TriageKind;
  /** The epic's key, the person's account id, the other issue's key. */
  value: string;
  /** What it reads as: the epic's title, the person's name, the issue's summary. */
  label: string;
  evidence: Evidence[];
  /** The person, for their face (Assignee). */
  person?: Person;
  /** The words both summaries hold (Same words), as typed in the other one. */
  words?: string[];
  /** The other issue's status (Same words). */
  status?: { name: string; category: StatusCategory };
}

/** Each issue's suggestions, by key. */
export type TriageSuggestions = Record<string, TriageSuggestion[]>;

/** A suggestion the user dismissed: that value never returns for that issue. */
export interface TriageDismissal {
  key: string;
  kind: TriageKind;
  value: string;
}

/** An issue as suggestions read it. */
export interface TriageRecord {
  key: string;
  projectKey: string;
  summary: string;
  status: { name: string; category: StatusCategory };
  /** When it was resolved (else last updated, for a done one), epoch ms. */
  doneAt?: number;
  createdAt: number;
  reporter?: Person;
  assignee?: Person;
  epicKey?: string;
  components: string[];
  labels: string[];
}

/** A stored issue as suggestions read it, with what its payload adds. */
export function triageRecord(
  issue: Pick<
    Issue,
    | 'key'
    | 'projectKey'
    | 'summary'
    | 'status'
    | 'createdAt'
    | 'updatedAt'
    | 'reporter'
    | 'assignee'
    | 'assigneeId'
    | 'epic'
  >,
  extra: { components?: string[]; labels?: string[]; resolvedAt?: number } = {},
): TriageRecord {
  const done = issue.status.category === 'done';
  const assignee: Person | undefined =
    issue.assignee ??
    (issue.assigneeId
      ? { id: issue.assigneeId, name: issue.assigneeId }
      : undefined);
  return {
    key: issue.key,
    projectKey: issue.projectKey,
    summary: issue.summary,
    status: { name: issue.status.name, category: issue.status.category },
    ...(done ? { doneAt: extra.resolvedAt ?? issue.updatedAt } : {}),
    createdAt: issue.createdAt,
    ...(issue.reporter ? { reporter: issue.reporter } : {}),
    ...(assignee
      ? {
          assignee: {
            id: assignee.id,
            name: assignee.name,
            ...(assignee.avatarUrl ? { avatarUrl: assignee.avatarUrl } : {}),
          },
        }
      : {}),
    ...(issue.epic ? { epicKey: issue.epic.key } : {}),
    components: extra.components ?? [],
    labels: extra.labels ?? [],
  };
}

/** An issue the summary's words found (Relay's issue search, BM25). */
export interface SameWordsHit {
  issue: TriageRecord;
  /** BM25 as SQLite gives it: lower (more negative) is better. */
  score: number;
  /** The query's words its summary holds, as written there. */
  words: string[];
}

/** How a related issue is related. */
export type RelatedVia = 'link' | 'names' | 'namedBy' | 'code';

export interface TriageInput {
  issue: TriageRecord;
  /** The user's account id. */
  me: string | null;
  now: number;
  /** Issues related to it, each with how (its Jira links, keys in text, shared code). */
  related: { issue: TriageRecord; via: RelatedVia }[];
  /** Other issues of its project, as stored: the reporter's history. */
  history: readonly TriageRecord[];
  /** The open epics of the followed projects. */
  openEpics: readonly { key: string; summary: string }[];
  /** Who committed to the files its related issues changed, matched to Jira people. */
  authors: readonly PersonCommits[];
  /** Whom it can be given to; empty when nobody is known yet (then anyone). */
  assignable: readonly Person[];
  sameWords: readonly SameWordsHit[];
  /** What the user dismissed for this issue. */
  dismissed: readonly Pick<TriageDismissal, 'kind' | 'value'>[];
}

const DAY = 86_400_000;
/** How far back the reporter's history and Same words look. */
export const HISTORY_DAYS = 90;
/** A linked issue's assignee counts while it's open or done this recently. */
export const LINKED_DONE_DAYS = 30;
/** The reporter's history counts when this many agree, and more than half. */
export const HISTORY_AT_LEAST = 3;
/** Same words: at most this many issues. */
export const SAME_WORDS_MAX = 3;
/** Same words: a hit stays while its score is at least this share of the best. */
export const SAME_WORDS_BAR = 0.5;
/** Same words: a hit needs at least this many words in common. */
export const SAME_WORDS_MIN_WORDS = 2;

/** `A`, `A and B`, `A, B and C`. */
export function listed(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const daysAgo = (at: number, now: number) => {
  const days = Math.max(0, Math.floor((now - at) / DAY));
  if (days === 0) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
};

const isDone = (issue: TriageRecord) => issue.status.category === 'done';

const VIA_WORDS: Record<RelatedVia, [one: string, many: string]> = {
  link: ['which it links', 'which it links'],
  names: ['which it names', 'which it names'],
  namedBy: ['which names it', 'which name it'],
  code: [
    'whose commits changed the same files',
    'whose commits changed the same files',
  ],
};

/** The reporter's other issues sharing a component or label, recent. */
function reporterHistory(input: TriageInput, by: 'topic' | 'component') {
  const { issue, now } = input;
  const reporter = issue.reporter?.id;
  if (!reporter) return { issues: [], topic: null };
  const shares = (other: TriageRecord) =>
    by === 'component'
      ? other.components.some((c) => issue.components.includes(c))
      : other.components.some((c) => issue.components.includes(c)) ||
        other.labels.some((l) => issue.labels.includes(l));
  const issues = input.history.filter(
    (other) =>
      other.key !== issue.key &&
      other.projectKey === issue.projectKey &&
      other.reporter?.id === reporter &&
      now - other.createdAt <= HISTORY_DAYS * DAY &&
      shares(other),
  );
  // What they share, to name it ("Checkout API").
  const counts = new Map<string, number>();
  for (const other of issues)
    for (const name of [...other.components, ...other.labels])
      if (issue.components.includes(name) || issue.labels.includes(name))
        counts.set(name, (counts.get(name) ?? 0) + 1);
  const topic = [...counts].sort(([, a], [, b]) => b - a)[0]?.[0] ?? null;
  return { issues, topic };
}

/** The value most of `values` take, when it's at least `least` and more than half. */
function majority(values: readonly (string | undefined)[], least: number) {
  const counts = new Map<string, number>();
  for (const value of values)
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  const [top, count] = [...counts].sort(([, a], [, b]) => b - a)[0] ?? [];
  return top && count! >= least && count! * 2 > values.length
    ? { value: top, count: count! }
    : null;
}

/**
 * The one candidate with the most sources, or null when two tie (sources
 * that disagree say nothing).
 */
function strongest<T extends { sources: number }>(candidates: T[]) {
  const sorted = [...candidates].sort((a, b) => b.sources - a.sources);
  if (sorted.length === 0) return null;
  if (sorted.length > 1 && sorted[1].sources >= sorted[0].sources) return null;
  return sorted[0];
}

function suggestEpic(input: TriageInput): TriageSuggestion | null {
  const { issue } = input;
  if (issue.epicKey) return null;
  const open = new Map(input.openEpics.map((epic) => [epic.key, epic]));
  // Related issues in an open epic, by epic, each issue once (its closest tie).
  const byEpic = new Map<string, { via: RelatedVia; issue: TriageRecord }[]>();
  const seen = new Set<string>();
  for (const one of input.related) {
    const epic = one.issue.epicKey;
    if (!epic || !open.has(epic) || seen.has(one.issue.key)) continue;
    if (one.issue.key === issue.key || epic === issue.key) continue;
    seen.add(one.issue.key);
    const list = byEpic.get(epic) ?? [];
    list.push(one);
    byEpic.set(epic, list);
  }
  const history = reporterHistory(input, 'topic');
  const went = majority(
    history.issues.map((other) =>
      other.epicKey && open.has(other.epicKey) ? other.epicKey : undefined,
    ),
    HISTORY_AT_LEAST,
  );
  const candidates = [...new Set([...byEpic.keys(), went?.value])]
    .filter((epic): epic is string => !!epic)
    .map((epic) => {
      const records = byEpic.get(epic) ?? [];
      return {
        epic,
        records,
        history: went?.value === epic ? went.count : 0,
        direct: records.some((one) => one.via === 'link'),
        sources: records.length + (went?.value === epic ? 1 : 0),
      };
    });
  const best = strongest(candidates);
  if (!best || !(best.direct || best.sources >= 2)) return null;
  const epic = open.get(best.epic)!;
  const evidence: Evidence[] = [];
  for (const via of ['link', 'names', 'namedBy', 'code'] as RelatedVia[]) {
    const keys = best.records
      .filter((one) => one.via === via)
      .map((one) => one.issue.key);
    if (keys.length === 0) continue;
    const [one, many] = VIA_WORDS[via];
    evidence.push({
      text: `${listed(keys)}, ${keys.length > 1 ? many : one}, ${keys.length > 1 ? 'are' : 'is'} in ${epic.summary}.`,
      keys,
    });
  }
  if (best.history > 0) {
    const reporter = issue.reporter!;
    const keys = history.issues
      .filter((other) => other.epicKey === best.epic)
      .map((other) => other.key);
    evidence.push({
      text: `${best.history} of ${reporter.name}’s last ${history.issues.length} ${history.topic ?? ''} issues went there too.`.replace(
        /\s+/g,
        ' ',
      ),
      keys,
      people: [reporter.id],
    });
  }
  return { kind: 'epic', value: epic.key, label: epic.summary, evidence };
}

function suggestAssignee(input: TriageInput): TriageSuggestion | null {
  const { issue, now, me } = input;
  if (issue.assignee) return null;
  const assignable = new Set(input.assignable.map((person) => person.id));
  const allowed = (id: string) => assignable.size === 0 || assignable.has(id);
  const people = new Map<
    string,
    {
      person: Person;
      linked: TriageRecord[];
      code?: PersonCommits;
      history?: { count: number; of: number; keys: string[] };
    }
  >();
  const entry = (person: Person) => {
    const found = people.get(person.id) ?? { person, linked: [] };
    people.set(person.id, found);
    return found;
  };
  // Who had the issues it links, while open or lately done.
  const linkedSeen = new Set<string>();
  for (const one of input.related) {
    if (one.via !== 'link' || linkedSeen.has(one.issue.key)) continue;
    linkedSeen.add(one.issue.key);
    const { assignee } = one.issue;
    if (!assignee) continue;
    const recent =
      !isDone(one.issue) ||
      (one.issue.doneAt !== undefined &&
        now - one.issue.doneAt <= LINKED_DONE_DAYS * DAY);
    if (recent) entry(assignee).linked.push(one.issue);
  }
  // Who made most commits to the files its related issues changed.
  const [top, next] = input.authors;
  if (top && top.commits >= 2 && (!next || top.commits > next.commits)) {
    entry(top.person).code = top;
  }
  // Who resolved the reporter's issues of the same component.
  const history = reporterHistory(input, 'component');
  const resolved = history.issues.filter(isDone);
  const resolver = majority(
    resolved.map((other) => other.assignee?.id),
    HISTORY_AT_LEAST,
  );
  if (resolver) {
    const person = resolved.find(
      (other) => other.assignee?.id === resolver.value,
    )!.assignee!;
    entry(person).history = {
      count: resolver.count,
      of: resolved.length,
      keys: resolved
        .filter((other) => other.assignee?.id === resolver.value)
        .map((other) => other.key),
    };
  }
  const candidates = [...people.values()]
    .filter((one) => allowed(one.person.id))
    .map((one) => ({
      ...one,
      sources: one.linked.length + (one.code ? 1 : 0) + (one.history ? 1 : 0),
    }))
    // The user only on more than one source.
    .filter((one) => one.person.id !== me || one.sources >= 2);
  const best = strongest(candidates);
  if (!best || !(best.linked.length > 0 || best.sources >= 2)) return null;
  const { person } = best;
  const evidence: Evidence[] = [];
  if (best.linked.length > 0) {
    const parts = best.linked.map((other) =>
      isDone(other) && other.doneAt !== undefined
        ? `${other.key} (done ${daysAgo(other.doneAt, now)})`
        : `${other.key} (${other.status.name})`,
    );
    evidence.push({
      text: `Has ${listed(parts)}, which it links.`,
      keys: best.linked.map((other) => other.key),
      people: [person.id],
    });
  }
  if (best.code) {
    const relatedKeys = [
      ...new Set(input.related.map((one) => one.issue.key)),
    ].slice(0, 3);
    const where = best.code.topFile ? ` most to ${best.code.topFile}` : '';
    evidence.push({
      text: `Made ${best.code.commits} commits to the files ${listed(relatedKeys)} changed,${where}.`.replace(
        /,\./,
        '.',
      ),
      keys: relatedKeys,
      ...(best.code.topFile ? { files: [best.code.topFile] } : {}),
      people: [person.id],
    });
  }
  if (best.history) {
    const reporter = issue.reporter!;
    evidence.push({
      text: `Resolved ${best.history.count} of ${reporter.name}’s last ${best.history.of} ${history.topic ?? ''} issues.`.replace(
        /\s+/g,
        ' ',
      ),
      keys: best.history.keys,
      people: [reporter.id, person.id],
    });
  }
  return {
    kind: 'assignee',
    value: person.id,
    label: person.name,
    person,
    evidence,
  };
}

/**
 * Issues the summary's words found: same project, open or done lately,
 * not linked already, with words enough in common, above a bar relative to
 * the best hit; a search, never a verdict.
 */
export function sameWords(input: TriageInput): TriageSuggestion[] {
  const { issue, now } = input;
  const linked = new Set(input.related.map((one) => one.issue.key));
  const hits = input.sameWords.filter(
    (hit) =>
      hit.issue.key !== issue.key &&
      hit.issue.projectKey === issue.projectKey &&
      !linked.has(hit.issue.key) &&
      hit.words.length >= SAME_WORDS_MIN_WORDS &&
      (!isDone(hit.issue) ||
        now - (hit.issue.doneAt ?? hit.issue.createdAt) <= HISTORY_DAYS * DAY),
  );
  const best = Math.min(0, ...hits.map((hit) => hit.score));
  return hits
    .filter((hit) => best < 0 && hit.score <= best * SAME_WORDS_BAR)
    .sort((a, b) => a.score - b.score)
    .slice(0, SAME_WORDS_MAX)
    .map((hit) => ({
      kind: 'sameWords' as const,
      value: hit.issue.key,
      label: hit.issue.summary,
      words: hit.words,
      status: hit.issue.status,
      evidence: [
        {
          text: `Same words: ${hit.words.map((word) => `“${word}”`).join(', ')}.`,
          keys: [hit.issue.key],
        },
      ],
    }));
}

/** Every suggestion for one issue, dismissed values left out: Epic, Assignee, Same words. */
export function suggestTriage(input: TriageInput): TriageSuggestion[] {
  const dismissed = new Set(
    input.dismissed.map((one) => `${one.kind}\n${one.value}`),
  );
  return [suggestEpic(input), suggestAssignee(input), ...sameWords(input)]
    .filter((one): one is TriageSuggestion => one !== null)
    .filter((one) => !dismissed.has(`${one.kind}\n${one.value}`));
}

/** The suggestions Accept All takes: Epic and Assignee (Same words is the user's). */
export const acceptable = (suggestions: readonly TriageSuggestion[]) =>
  suggestions.filter((one) => one.kind !== 'sameWords');

/** How many suggestions a Triage row marks with ✦; none when 0. */
export const suggestionCount = (
  suggestions: readonly TriageSuggestion[] | undefined,
) => suggestions?.length ?? 0;
