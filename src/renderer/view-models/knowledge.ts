// Product knowledge as the Product page draws it (docs/plans/product-knowledge.md
// §8): the words and marks for statuses and results, citations' lines, the
// concept tree, History's rows, Ask's reading chips, what was searched, and
// an answer as Markdown. Every status and result says itself in a word and
// an icon, never by colour alone.

import {
  counted,
  formatClock,
  formatDayMonth,
  type TimeFormat,
} from '../../shared/format';
import type {
  Answer,
  AnswerResult,
  Cited,
  CodeView,
  ConceptHistory,
  ConceptPage,
  ConceptSummary,
  ConflictView,
  EvidenceDetail,
  EvidenceGroup,
  HistoryChange,
  KnowledgeStatus,
  QuestionKind,
  QuestionReading,
  ReleaseRef,
  SourceRef,
  StatementView,
} from '../../shared/knowledge/api';
import type {
  CorrectionBody,
  Modality,
  PassageStatus,
} from '../../shared/knowledge/types';
import type { DiffRun } from '../../shared/text-diff';
import type { TreeNode } from '../../shared/tree';
import type { IconName } from '../primitives';

/** A `StatePill`'s tone. */
export type TagTone = 'ok' | 'sel' | 'rev' | 'bad' | 'muted';

/** A status or result as a pill: its word, its icon and its tone. */
export interface KnowledgeTag {
  label: string;
  icon: IconName;
  tone: TagTone;
}

export const STATUS_TAGS: Record<PassageStatus | 'recorded', KnowledgeTag> = {
  shipped: { label: 'Shipped', icon: 'check-circle', tone: 'ok' },
  pending: { label: 'Pending', icon: 'clock', tone: 'rev' },
  planned: { label: 'Planned', icon: 'calendar', tone: 'sel' },
  rejected: { label: 'Rejected', icon: 'ban', tone: 'bad' },
  discussed: { label: 'Discussed', icon: 'comment', tone: 'muted' },
  does: { label: 'Does', icon: 'commit', tone: 'ok' },
  recorded: { label: 'Recorded', icon: 'pencil', tone: 'muted' },
};

export const RESULT_TAGS: Record<AnswerResult, KnowledgeTag> = {
  answered: { label: 'Answered', icon: 'check-circle', tone: 'ok' },
  conflicting: { label: 'Conflicting', icon: 'warning', tone: 'bad' },
  'evidence-only': { label: 'Evidence only', icon: 'info', tone: 'muted' },
  'no-evidence': { label: 'No evidence', icon: 'circle-slash', tone: 'muted' },
};

/** A concept's glossary state. */
export const CONCEPT_STATE_TAGS: Record<ConceptSummary['state'], KnowledgeTag> =
  {
    proposed: { label: 'Proposed', icon: 'dot-hollow', tone: 'sel' },
    accepted: { label: 'Accepted', icon: 'check', tone: 'ok' },
    rejected: { label: 'Rejected', icon: 'ban', tone: 'muted' },
  };

/** A conflict's review state. */
export const CONFLICT_STATE_TAGS: Record<ConflictView['state'], KnowledgeTag> =
  {
    proposed: { label: 'To review', icon: 'warning', tone: 'bad' },
    confirmed: { label: 'Confirmed', icon: 'check', tone: 'rev' },
    dismissed: { label: 'Dismissed', icon: 'ban', tone: 'muted' },
    resolved: { label: 'Resolved', icon: 'check-circle', tone: 'ok' },
  };

export const GROUP_TITLES: Record<EvidenceGroup, string> = {
  code: 'Code',
  spec: 'Spec',
  decisions: 'Decisions',
  planned: 'Planned',
  discussed: 'Discussed',
  recorded: 'Recorded',
};

export const MODALITY_WORDS: Record<Modality, string> = {
  must: 'must',
  should: 'should',
  will: 'will',
  does: 'does',
  may: 'may',
};

export const KIND_WORDS: Record<QuestionKind, string> = {
  does: 'how it works',
  should: 'what it should do',
  which: 'which',
  when: 'when',
  who: 'who',
  changes: 'what changed',
  about: 'everything about',
  why: 'why',
};

/** What a History line did: `+` started, `~` changed, `−` ended. */
export const CHANGE_MARKS: Record<
  HistoryChange['kind'],
  { mark: string; label: string; tone: TagTone }
> = {
  added: { mark: '+', label: 'Added', tone: 'ok' },
  changed: { mark: '~', label: 'Changed', tone: 'rev' },
  ended: { mark: '−', label: 'Ended', tone: 'bad' },
  planned: { mark: '+', label: 'Planned', tone: 'sel' },
  moved: { mark: '→', label: 'Moved', tone: 'sel' },
  rejected: { mark: '−', label: 'Rejected', tone: 'muted' },
};

/** A source's mark: an issue, a comment, a commit, a file, a recorded answer. */
export function sourceIcon(source: SourceRef): IconName {
  switch (source.kind) {
    case 'issue':
      return 'type-story';
    case 'comment':
      return 'comment';
    case 'commit':
      return 'commit';
    case 'doc':
      return 'file';
    case 'code':
      return 'branch';
    case 'recorded':
      return 'pencil';
  }
}

/** Whether a source can be opened: an issue in the app, a commit on its site. */
export const canOpenSource = (source: SourceRef) =>
  !!source.issueKey || (!!source.repo && !!source.sha);

/** `Sep 18`: a release's date, or a written one. */
const dayOf = (date: string | number) =>
  formatDayMonth(typeof date === 'number' ? date : new Date(`${date}T12:00`));

/**
 * When it holds: `since 2.3.0 · Sep 18` (released), `planned for 2.5.0`
 * (not yet), else the day it was written.
 */
export function releaseText(release: ReleaseRef | null, at: number): string {
  if (!release) return dayOf(at);
  const day = release.date ? ` · ${dayOf(release.date)}` : '';
  return release.released
    ? `since ${release.name}${day}`
    : `planned for ${release.name}${day}`;
}

/** A citation's quiet line: author, date and release. */
export function citedMeta(cited: Cited): string {
  return [
    cited.author,
    dayOf(cited.at),
    cited.release ? releaseText(cited.release, cited.at) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Text in runs, the matched ones marked: a quote's highlights. */
export interface TextRun {
  text: string;
  hit: boolean;
}

/** `text` cut at `ranges` ([start, end) pairs, any order, may overlap). */
export function markedRuns(
  text: string,
  ranges: readonly (readonly [number, number])[],
): TextRun[] {
  const sorted = ranges
    .map(([start, end]) => [Math.max(0, start), Math.min(text.length, end)])
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  const runs: TextRun[] = [];
  let at = 0;
  for (const [start, end] of sorted) {
    if (end <= at) continue;
    const from = Math.max(start, at);
    if (from > at) runs.push({ text: text.slice(at, from), hit: false });
    runs.push({ text: text.slice(from, end), hit: true });
    at = end;
  }
  if (at < text.length) runs.push({ text: text.slice(at), hit: false });
  return runs;
}

/** `Searched: 2 projects · 1,240 issues · relay-web at HEAD · 3,812 passages`. */
export function searchedText(searched: Answer['searched']): string {
  const repos = searched.repos.map(
    (repo) =>
      `${repo.name} at ${repo.rev.length > 12 ? repo.rev.slice(0, 7) : repo.rev}`,
  );
  return [
    counted(searched.projects.length, 'project'),
    counted(searched.issues, 'issue'),
    ...repos,
    counted(searched.passages, 'passage'),
  ].join(' · ');
}

/** One of Ask's "Read as" chips. */
export interface ReadingChip {
  id: string;
  /** Quiet: what it is (`concept`, `as of`). */
  label: string;
  /** What Relay read (`3DS`, `today`). */
  value: string;
}

/** How a question was read, as chips: its kind, concepts, words and time. */
export function readingChips(reading: QuestionReading): ReadingChip[] {
  return [
    { id: 'kind', label: 'asks', value: KIND_WORDS[reading.kind] },
    ...reading.concepts.map((concept) => ({
      id: `concept:${concept.id}`,
      label: 'concept',
      value: concept.name,
    })),
    ...(reading.words.length > 0
      ? [{ id: 'words', label: 'words', value: reading.words.join(', ') }]
      : []),
    { id: 'asOf', label: 'as of', value: reading.asOf ?? 'today' },
    ...(reading.since
      ? [{ id: 'since', label: 'since', value: reading.since }]
      : []),
  ];
}

const QUESTION_START =
  /^(how|what|which|who|when|does|do|did|is|are|should|why)\b/i;

/** Text shaped like a question: ⌘K offers to Ask it. */
export function looksLikeQuestion(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 4) return false;
  return trimmed.endsWith('?') || QUESTION_START.test(trimmed);
}

/** Every citation in an answer by number, wherever it's listed. */
export function citationsOf(answer: Answer): Map<number, Cited> {
  const found = new Map<number, Cited>();
  const add = (cited: Cited) => {
    if (!found.has(cited.n)) found.set(cited.n, cited);
  };
  answer.groups.forEach((group) => group.items.forEach(add));
  answer.closest.forEach(add);
  answer.conflicts.forEach((conflict) => {
    add(conflict.a);
    add(conflict.b);
  });
  return found;
}

/** Whether an answer can be filled in by a person: nothing states it. */
export const canRecordAnswer = (answer: Answer) =>
  answer.result === 'evidence-only' || answer.result === 'no-evidence';

const cites = (numbers: readonly number[]) =>
  numbers.map((n) => `[${n}]`).join('');

/** A quote kept as one Markdown line. */
const quoted = (text: string) => `“${text.replace(/\s+/g, ' ').trim()}”`;

function citedLine(cited: Cited): string {
  const meta = [
    STATUS_TAGS[cited.status].label,
    cited.source.label,
    citedMeta(cited),
  ]
    .filter(Boolean)
    .join(' · ');
  return `[${cited.n}] ${quoted(cited.quote)} (${meta})`;
}

/**
 * An answer as Markdown, for the clipboard: the question, the result, the
 * lead with its citations, the evidence by group, the timeline, the
 * conflicts, what was searched and the answer id. The same answer always
 * gives the same text.
 */
export function answerMarkdown(answer: Answer): string {
  const lines: string[] = [
    `**${answer.question.trim()}**`,
    '',
    `_${RESULT_TAGS[answer.result].label}_`,
  ];
  if (answer.lead.length > 0) {
    lines.push(
      '',
      answer.lead
        .map(
          (sentence) =>
            `${sentence.text}${sentence.cites.length ? ' ' : ''}${cites(sentence.cites)}`,
        )
        .join(' '),
    );
  }
  for (const group of answer.groups) {
    if (group.items.length === 0) continue;
    lines.push('', `### ${GROUP_TITLES[group.group]}`, '');
    for (const cited of group.items) lines.push(`- ${citedLine(cited)}`);
  }
  if (answer.timeline.length > 0) {
    lines.push('', '### Timeline', '');
    for (const step of answer.timeline) {
      lines.push(
        `- ${step.label}: ${step.text} ${cites(step.cites)}`.trimEnd(),
      );
    }
  }
  if (answer.conflicts.length > 0) {
    lines.push('', '### Conflicts', '');
    for (const conflict of answer.conflicts) {
      lines.push(
        `- ${conflict.reason}: ${quoted(conflict.a.quote)} [${conflict.a.n}] vs ${quoted(conflict.b.quote)} [${conflict.b.n}]`,
      );
    }
  }
  if (answer.closest.length > 0) {
    lines.push('', '### Closest evidence', '');
    for (const cited of answer.closest) lines.push(`- ${citedLine(cited)}`);
  }
  if (answer.needsAgent) lines.push('', `> ${answer.needsAgent}`);
  lines.push('', `Searched: ${searchedText(answer.searched)}`);
  if (answer.id) lines.push('', `answer ${answer.id}`);
  return `${lines.join('\n')}\n`;
}

/** A concept's statements and code, as a count (its row's number). */
export const conceptTotal = (concept: ConceptSummary) =>
  concept.counts.shipped +
  concept.counts.pending +
  concept.counts.planned +
  concept.counts.rejected +
  concept.counts.discussed +
  concept.counts.does;

const LATELY = 14 * 24 * 60 * 60 * 1000;

/** Whether a concept's name or one of its aliases has `filter` in it. */
export function matchesConcept(concept: ConceptSummary, filter: string) {
  const needle = filter.trim().toLowerCase();
  if (!needle) return true;
  return [concept.name, ...concept.aliases].some((name) =>
    name.toLowerCase().includes(needle),
  );
}

/** Changed in the last two weeks: its row's dot. */
export const changedLately = (concept: ConceptSummary, now: number) =>
  concept.changedAt !== null && now - concept.changedAt < LATELY;

/**
 * Concepts as a tree by their parents: each under its first parent that's
 * listed (more than one parent is allowed; one is shown as primary), the
 * rest at the root, by name. A loop of parents is cut where it closes.
 */
export function conceptTree(
  concepts: readonly ConceptSummary[],
): TreeNode<ConceptSummary>[] {
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const parentOf = (concept: ConceptSummary) =>
    concept.parents.find((id) => id !== concept.id && byId.has(id));
  const children = new Map<string, ConceptSummary[]>();
  const roots: ConceptSummary[] = [];
  for (const concept of concepts) {
    const parent = parentOf(concept);
    if (parent)
      children.set(parent, [...(children.get(parent) ?? []), concept]);
    else roots.push(concept);
  }
  const byName = (a: ConceptSummary, b: ConceptSummary) =>
    a.name.localeCompare(b.name);
  const placed = new Set<string>();
  const node = (concept: ConceptSummary): TreeNode<ConceptSummary> => {
    placed.add(concept.id);
    const kids = (children.get(concept.id) ?? [])
      .filter((kid) => !placed.has(kid.id))
      .sort(byName);
    return {
      key: concept.id,
      item: concept,
      children: kids.length > 0 ? kids.map(node) : undefined,
    };
  };
  const tree = roots.sort(byName).map(node);
  // Concepts only reachable through a loop: the first by name at the root,
  // the loop under it, once each.
  for (const concept of [...concepts].sort(byName)) {
    if (!placed.has(concept.id)) tree.push(node(concept));
  }
  return tree;
}

/** A change's words: ~~before~~ → after, when it says what it was. */
export function changeDiff(change: HistoryChange): DiffRun[] | undefined {
  if (!change.before) return undefined;
  return [
    { op: 'del', text: change.before },
    { op: 'same', text: ' → ' },
    { op: 'add', text: change.text },
  ];
}

/** A row of a History list: a release's (or month's) header, or a change. */
export type HistoryRow =
  | {
      kind: 'group';
      key: string;
      title: string;
      detail: string;
      count: number;
    }
  | { kind: 'change'; key: string; change: HistoryChange };

/** History's groups as one list: each release's header, then its changes. */
export function historyRows(history: ConceptHistory): HistoryRow[] {
  return history.groups.flatMap((group, index) => {
    const header: HistoryRow = {
      kind: 'group',
      key: `group:${index}:${group.label}`,
      title: group.label,
      detail: group.release
        ? [
            group.release.released ? null : 'planned',
            group.release.date ? dayOf(group.release.date) : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
      count: group.changes.length,
    };
    return [
      header,
      ...group.changes.map((change, at): HistoryRow => ({
        kind: 'change',
        key: `change:${index}:${at}:${change.statementId ?? change.text}`,
        change,
      })),
    ];
  });
}

/** A Now tab's rows: each status's header, then its statements and code. */
export type NowRow =
  | { kind: 'group'; key: string; title: string; count: number }
  | { kind: 'statement'; key: string; statement: StatementView }
  | { kind: 'code'; key: string; code: CodeView };

const NOW_TITLES = {
  shipped: 'Shipped',
  pending: 'Pending',
  planned: 'Planned',
};

export function nowRows(page: ConceptPage): NowRow[] {
  const rows: NowRow[] = page.now
    .filter((group) => group.statements.length > 0)
    .flatMap((group): NowRow[] => [
      {
        kind: 'group',
        key: `group:${group.status}`,
        title: NOW_TITLES[group.status],
        count: group.statements.length,
      },
      ...group.statements.map((statement): NowRow => ({
        kind: 'statement',
        key: statement.id,
        statement,
      })),
    ]);
  if (page.code.length === 0) return rows;
  return [
    ...rows,
    {
      kind: 'group',
      key: 'group:code',
      title: 'Code',
      count: page.code.length,
    },
    ...page.code.map((code): NowRow => ({ kind: 'code', key: code.id, code })),
  ];
}

/** The Code tab's rows: each file's header, then its evidence by line. */
export type CodeRow =
  | { kind: 'group'; key: string; title: string; detail: string; count: number }
  | { kind: 'code'; key: string; code: CodeView };

export function codeRows(code: readonly CodeView[]): CodeRow[] {
  const files = new Map<string, CodeView[]>();
  for (const item of code) {
    const file = `${item.repo}:${item.path}`;
    files.set(file, [...(files.get(file) ?? []), item]);
  }
  return [...files.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([file, items]): CodeRow[] => [
      {
        kind: 'group',
        key: `file:${file}`,
        title: items[0].path,
        detail: items[0].repo,
        count: items.length,
      },
      ...[...items]
        .sort((a, b) => a.line - b.line)
        .map((item): CodeRow => ({ kind: 'code', key: item.id, code: item })),
    ]);
}

/** The issue keys a concept's evidence comes from, once each, in order. */
export function evidenceIssueKeys(
  page: ConceptPage,
  discussed: readonly Cited[] = [],
): string[] {
  const keys = [
    ...page.now.flatMap((group) => group.statements.map((s) => s.source)),
    ...page.code.map((code) => code.source),
    ...page.conflicts.flatMap((conflict) => [
      conflict.a.source,
      conflict.b.source,
    ]),
    ...discussed.map((cited) => cited.source),
  ]
    .map((source) => source.issueKey)
    .filter((key): key is string => !!key);
  return [...new Set(keys)];
}

/** A concept's header line: `6 shipped · 1 pending · 2 planned · 4 in code`. */
export function conceptCounts(concept: ConceptSummary): string {
  const { counts } = concept;
  return [
    [counts.shipped, 'shipped'],
    [counts.pending, 'pending'],
    [counts.planned, 'planned'],
    [counts.discussed, 'discussed'],
    [counts.rejected, 'rejected'],
    [counts.code, 'in code'],
  ]
    .filter(([n]) => (n as number) > 0)
    .map(([n, word]) => `${n} ${word}`)
    .join(' · ');
}

/** The Glossary's rows: what's to review first, then the rest, by name. */
export type GlossaryRow =
  | { kind: 'group'; key: string; title: string; count: number }
  | { kind: 'concept'; key: string; concept: ConceptSummary };

const GLOSSARY_ORDER: ConceptSummary['state'][] = [
  'proposed',
  'accepted',
  'rejected',
];
const GLOSSARY_TITLES = {
  proposed: 'To review',
  accepted: 'Accepted',
  rejected: 'Rejected',
};

export function glossaryRows(
  concepts: readonly ConceptSummary[],
): GlossaryRow[] {
  return GLOSSARY_ORDER.flatMap((state): GlossaryRow[] => {
    const these = concepts
      .filter((concept) => concept.state === state)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (these.length === 0) return [];
    return [
      {
        kind: 'group',
        key: `group:${state}`,
        title: GLOSSARY_TITLES[state],
        count: these.length,
      },
      ...these.map((concept): GlossaryRow => ({
        kind: 'concept',
        key: concept.id,
        concept,
      })),
    ];
  });
}

/**
 * After deciding on `id`: the next concept still to review below it, else
 * the first above it, else `id` stays picked.
 */
export function nextToReview(rows: readonly GlossaryRow[], id: string): string {
  const proposed = rows.flatMap((row) =>
    row.kind === 'concept' && row.concept.state === 'proposed' ? [row.key] : [],
  );
  const at = proposed.indexOf(id);
  const rest = [
    ...proposed.slice(at + 1),
    ...proposed.slice(0, Math.max(0, at)),
  ];
  return rest.find((key) => key !== id) ?? id;
}

/**
 * A conflict's decision as a correction, keyed on where both sides are
 * (`ConflictView.locators`, else each side's `Cited.locator`); null while
 * main hasn't said where they are.
 */
export function conflictCorrection(
  conflict: ConflictView,
  decision: 'confirmed' | 'dismissed',
  right?: 'a' | 'b',
): CorrectionBody | null {
  const a = conflict.locators?.a ?? conflict.a.locator;
  const b = conflict.locators?.b ?? conflict.b.locator;
  if (!a || !b) return null;
  return {
    kind: 'conflict',
    a,
    b,
    decision,
    ...(right ? { right } : {}),
  };
}

/** Conflicts to review first, then the confirmed, then the settled. */
export function conflictRows(conflicts: readonly ConflictView[]): (
  | { kind: 'conflict'; key: string; conflict: ConflictView }
  | {
      kind: 'group';
      key: string;
      title: string;
      count: number;
    }
)[] {
  const order: ConflictView['state'][] = [
    'proposed',
    'confirmed',
    'resolved',
    'dismissed',
  ];
  return order.flatMap((state) => {
    const these = conflicts.filter((conflict) => conflict.state === state);
    if (these.length === 0) return [];
    return [
      {
        kind: 'group' as const,
        key: `group:${state}`,
        title: CONFLICT_STATE_TAGS[state].label,
        count: these.length,
      },
      ...these.map((conflict) => ({
        kind: 'conflict' as const,
        key: conflict.id,
        conflict,
      })),
    ];
  });
}

/** `12 to review`, or nothing. */
export function toReview(concepts: readonly ConceptSummary[]): string | null {
  const n = concepts.filter((concept) => concept.state === 'proposed').length;
  return n > 0 ? `${n} to review` : null;
}

/** Concepts' names by id, for parents and readings. */
export const conceptNames = (concepts: readonly ConceptSummary[]) =>
  new Map(concepts.map((concept) => [concept.id, concept.name]));

/** The Product page's status line, and whether indexing is under way. */
export function knowledgeStatusLine(
  status: KnowledgeStatus,
  timeFormat: TimeFormat,
): { text: string; busy: boolean; tone: 'quiet' | 'error' } {
  if (status.phase === 'error') {
    return {
      text: `Indexing failed${status.error ? `: ${status.error}` : ''}`,
      busy: false,
      tone: 'error',
    };
  }
  if (status.phase !== 'idle') {
    const progress =
      status.total > 0
        ? ` · ${status.done.toLocaleString()} of ${status.total.toLocaleString()}`
        : '';
    return {
      text: status.label ?? `Indexing${progress}`,
      busy: true,
      tone: 'quiet',
    };
  }
  if (status.lastRunAt === null) {
    return { text: 'Not indexed yet', busy: false, tone: 'quiet' };
  }
  const concepts = status.counts
    ? ` · ${counted(status.counts.concepts, 'concept')}`
    : '';
  return {
    text: `Indexed ${formatClock(status.lastRunAt, timeFormat)}${concepts}`,
    busy: false,
    tone: 'quiet',
  };
}

/** Nothing indexed yet: the first run's note, in place of every view. */
export const neverIndexed = (status: KnowledgeStatus) =>
  status.lastRunAt === null && status.phase === 'idle';

export const FIRST_RUN = {
  title: 'Nothing indexed yet',
  detail: 'Follow a project and link a repository, then Sync.',
};

/** Product knowledge's row in the title bar's sync list, while it runs. */
export function knowledgeSyncStep(
  status: KnowledgeStatus,
): { label: string; state: 'running'; count: string } | null {
  if (status.phase === 'idle' || status.phase === 'error') return null;
  return {
    label: status.label ?? 'Product knowledge',
    state: 'running',
    count: status.total > 0 ? `${status.done} / ${status.total}` : '',
  };
}

/** A citation as its row draws it. */
export interface CitedView {
  n: number;
  id: string;
  runs: TextRun[];
  tag: KnowledgeTag;
  sourceIcon: IconName;
  sourceLabel: string;
  meta: string;
  /** Its source opens (an issue, a commit). */
  openable: boolean;
}

export function citedView(cited: Cited): CitedView {
  return {
    n: cited.n,
    id: cited.id,
    runs: markedRuns(cited.quote, cited.highlight),
    tag: STATUS_TAGS[cited.status],
    sourceIcon: sourceIcon(cited.source),
    sourceLabel: cited.source.label,
    meta: citedMeta(cited),
    openable: canOpenSource(cited.source),
  };
}

const STATEMENT_KINDS = {
  behaviour: null,
  decision: 'Decision',
  scenario: 'Scenario',
};

/** A statement as its row draws it. */
export interface StatementRowView {
  id: string;
  sentence: string;
  tag: KnowledgeTag;
  /** `must`, `will`; `must not` when negated. */
  modality: string;
  when: string;
  sourceIcon: IconName;
  sourceLabel: string;
  openable: boolean;
  /** `Decision`, `Scenario`; none for a plain behaviour. */
  kind: string | null;
}

export function statementRowView(statement: StatementView): StatementRowView {
  const word = MODALITY_WORDS[statement.modality];
  return {
    id: statement.id,
    sentence: statement.sentence,
    tag: STATUS_TAGS[statement.status],
    modality: statement.positive ? word : `${word} not`,
    when: releaseText(statement.release, statement.at),
    sourceIcon: sourceIcon(statement.source),
    sourceLabel: statement.source.label,
    openable: canOpenSource(statement.source),
    kind: STATEMENT_KINDS[statement.kind],
  };
}

const CODE_KINDS = {
  call: 'Calls',
  value: 'Value',
  guard: 'Behind a flag',
  template: 'Template',
};

/** A code evidence line as its row draws it. */
export interface CodeRowView {
  id: string;
  text: string;
  /** `src/checkout/threeds/redirect.ts:12 · redirect`. */
  where: string;
  kind: string;
  tag: KnowledgeTag;
  sourceIcon: IconName;
  sourceLabel: string;
  openable: boolean;
}

export function codeRowView(code: CodeView): CodeRowView {
  return {
    id: code.id,
    text: code.text,
    where: `${code.path}:${code.line}${code.symbol ? ` · ${code.symbol}` : ''}`,
    kind: CODE_KINDS[code.kind],
    tag: STATUS_TAGS.does,
    sourceIcon: sourceIcon(code.source),
    sourceLabel: code.source.label,
    openable: canOpenSource(code.source),
  };
}

/** A sentence and the citations it rests on, as the answer card draws it. */
export interface CitingLineView {
  label?: string;
  text: string;
  cites: { n: number; label: string }[];
}

/** An answer as its card draws it. */
export function answerCardView(answer: Answer) {
  const citations = citationsOf(answer);
  const cites = (numbers: readonly number[]) =>
    numbers.map((n) => ({
      n,
      label: citations.get(n)?.source.label ?? `Evidence ${n}`,
    }));
  return {
    result: RESULT_TAGS[answer.result],
    lead: answer.lead.map((line): CitingLineView => ({
      text: line.text,
      cites: cites(line.cites),
    })),
    groups: answer.groups
      .filter((group) => group.items.length > 0)
      .map((group) => ({
        id: group.group,
        title: GROUP_TITLES[group.group],
        items: group.items.map(citedView),
      })),
    timeline: answer.timeline.map((step): CitingLineView => ({
      label: step.label,
      text: step.text,
      cites: cites(step.cites),
    })),
    conflicts: answer.conflicts.map((conflict) => ({
      id: conflict.id,
      reason: conflict.reason,
      a: citedView(conflict.a),
      b: citedView(conflict.b),
    })),
    closest: answer.closest.map(citedView),
    needsAgent: answer.needsAgent,
    searched: searchedText(answer.searched),
    // The id names itself (`answer:…`); the card says "answer" once.
    answerId: answer.id.replace(/^answer:/, ''),
  };
}

/** The evidence side panel's title: what it shows. */
export const evidenceTitle = (detail: EvidenceDetail) =>
  detail.statement ? 'Statement' : 'Code';

/** The source of evidence, whichever kind it is. */
export const evidenceSource = (detail: EvidenceDetail): SourceRef | null =>
  detail.statement?.source ?? detail.code?.source ?? null;

function statementDetail(statement: StatementView) {
  const word = MODALITY_WORDS[statement.modality];
  return [
    statement.positive ? word : `${word} not`,
    STATEMENT_KINDS[statement.kind],
    ...statement.quantities.map((quantity) => quantity.text),
  ]
    .filter(Boolean)
    .join(' · ');
}

function evidenceLine(detail: EvidenceDetail) {
  const { statement, code } = detail;
  if (statement) {
    return {
      runs: [{ text: statement.sentence, hit: false }],
      mono: false,
      tag: STATUS_TAGS[statement.status],
      detail: statementDetail(statement),
    };
  }
  return {
    runs: [{ text: code?.text ?? '', hit: false }],
    mono: true,
    tag: STATUS_TAGS.does,
    detail: code ? `${CODE_KINDS[code.kind]} · ${code.path}:${code.line}` : '',
  };
}

function evidenceWhen(detail: EvidenceDetail) {
  const { statement, code } = detail;
  if (statement) return releaseText(statement.release, statement.at);
  return code ? `${code.repo} at ${code.rev.slice(0, 7)}` : '';
}

/**
 * Evidence as the side panel draws it: the line, the passage with its span
 * marked, the source, what it replaced (kept, not deleted) and what
 * replaced it, the other side of each conflict, and its concepts.
 */
export function evidenceBodyView(detail: EvidenceDetail) {
  const { statement, code, passage, supersededBy } = detail;
  const source = evidenceSource(detail);
  const ownId = statement?.id ?? code?.id;
  return {
    line: evidenceLine(detail),
    passage: passage
      ? {
          headingPath: passage.headingPath.join(' › '),
          runs: markedRuns(passage.text, passage.span ? [passage.span] : []),
        }
      : null,
    source: {
      icon: source ? sourceIcon(source) : ('file' as IconName),
      label: source?.label ?? '',
      when: evidenceWhen(detail),
      author: statement?.author ?? null,
      openable: source ? canOpenSource(source) : false,
    },
    supersedes: detail.supersedes.map((older) => ({
      id: older.id,
      sentence: older.sentence,
      note: `was true ${releaseText(older.release, older.at)} · kept, not deleted`,
    })),
    supersededBy: supersededBy
      ? {
          id: supersededBy.id,
          sentence: supersededBy.sentence,
          note: releaseText(supersededBy.release, supersededBy.at),
        }
      : null,
    conflicts: detail.conflicts.map((conflict) => ({
      id: conflict.id,
      reason: conflict.reason,
      other: citedView(conflict.a.id === ownId ? conflict.b : conflict.a),
    })),
    concepts: detail.concepts,
  };
}

/** Questions to try: what's known about the concepts with the most to say. */
export function trySuggestions(concepts: readonly ConceptSummary[]): string[] {
  return concepts
    .filter((concept) => concept.state === 'accepted')
    .sort(
      (a, b) =>
        conceptTotal(b) - conceptTotal(a) || a.name.localeCompare(b.name),
    )
    .slice(0, 3)
    .map((concept) => `What do we know about ${concept.name}?`);
}
