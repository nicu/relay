// How evidence relates (docs/plans/product-knowledge.md §4.4–§4.6): which
// statement supersedes which for "now", which current sources conflict,
// and the answers the user recorded. Built once per index run from the
// projection, the log's issues, versions, changelogs, tags and commits,
// and the corrections; pure, so the same inputs relate the same way.

import type { Answer } from './api';
import { byCodeUnits, canonicalJson, idOf } from './hash';
import { identifierWords, stem, stemsOf } from './question';
import {
  buildReleaseIndex,
  effectiveTime,
  type EffectiveTime,
  type KnowledgeReleases,
} from './releases';
import { passageStatus } from './status';
import type {
  CodeEvidence,
  Concept,
  Correction,
  CorrectionBody,
  EvidenceLocator,
  JiraChangelogContent,
  KnowledgeSet,
  Passage,
  PassageStatus,
  SourceItem,
  Statement,
  StatusCategory,
} from './types';

/** What says what the product does now. */
export const CURRENT: ReadonlySet<PassageStatus> = new Set([
  'shipped',
  'pending',
  'does',
]);

/** An issue as knowledge's views name it. */
export interface IssueInfo {
  key: string;
  project: string;
  summary: string;
  status: string;
  category: StatusCategory;
  resolution: string | null;
  fixVersions: string[];
}

/** One side of a conflict. */
export type ConflictSide =
  | { kind: 'statement'; statement: Statement }
  | { kind: 'code'; code: CodeEvidence };

export type ConflictState = 'proposed' | 'confirmed' | 'dismissed' | 'resolved';

export interface ConflictRecord {
  id: string;
  state: ConflictState;
  reason: string;
  a: ConflictSide;
  b: ConflictSide;
  locators: { a: EvidenceLocator; b: EvidenceLocator };
  conceptIds: string[];
  right?: 'a' | 'b';
}

export interface RecordedAnswer {
  id: string;
  correction: Correction;
  body: Extract<CorrectionBody, { kind: 'answer' }>;
}

/** A file a revision holds, as the log names it: when it was read. */
export interface FileStamp {
  id: string;
  occurredAt: number;
}

export interface KnowledgeInput {
  set: KnowledgeSet;
  /**
   * The log's latest items that knowledge reads beside the projection:
   * issues, versions, changelogs, tags and commits. Others are ignored.
   */
  items: readonly SourceItem[];
  corrections: readonly Correction[];
  /** The `git.file` items' ids and times, for code at each revision. */
  files?: readonly FileStamp[];
  /** The projects knowledge reads; default: the issues' projects. */
  projects?: readonly string[];
}

/** Everything the views and answers read, indexed once per index run. */
export interface Knowledge {
  set: KnowledgeSet;
  releases: KnowledgeReleases;
  concepts: Map<string, Concept>;
  passages: Map<string, Passage>;
  statements: Map<string, Statement>;
  code: Map<string, CodeEvidence>;
  issues: Map<string, IssueInfo>;
  /** Fix Version changes per issue, oldest first. */
  changelogs: Map<string, JiraChangelogContent['entries']>;
  status: Map<string, PassageStatus>;
  time: Map<string, EffectiveTime>;
  /** Concepts a passage mentions or its statements name. */
  conceptsOfPassage: Map<string, Set<string>>;
  statementsOf: Map<string, Statement[]>;
  codeOf: Map<string, CodeEvidence[]>;
  passagesOf: Map<string, Passage[]>;
  /** A statement's supersessors, newest first. */
  supersededBy: Map<string, string[]>;
  /** What a statement supersedes, newest first. */
  supersedes: Map<string, string[]>;
  conflicts: ConflictRecord[];
  recorded: RecordedAnswer[];
  /** When each file at each revision was read: `repo#rev/path`. */
  files: Map<string, number>;
  searched: Answer['searched'];
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

// ── Code evidence's words and numbers ────────────────────────────────

/** A code value's literal, read: an array's items, a number, a string. */
export function codeValue(code: Pick<CodeEvidence, 'value'>): unknown {
  if (code.value === undefined) return undefined;
  try {
    return JSON.parse(code.value) as unknown;
  } catch {
    return code.value;
  }
}

const literal = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(literal).join(', ')}]`
    : typeof value === 'string'
      ? value
      : canonicalJson(value);

/** What a piece of code shows, in words (`CodeView.text`). */
export function codeText(code: CodeEvidence): string {
  switch (code.kind) {
    case 'call':
      return `calls ${code.detail}()`;
    case 'value':
      return code.value === undefined
        ? code.detail
        : `${code.detail} = ${literal(codeValue(code))}`;
    case 'guard':
      return `behind flag ${code.detail}`;
    case 'template':
      return `template ${code.detail}`;
  }
}

/** The unit a constant's name says: `REFUND_WINDOW_DAYS` is in days. */
export function codeUnit(detail: string): string {
  const words = identifierWords(detail);
  const last = words.at(-1) ?? '';
  if (/^days?$/.test(last)) return 'day';
  if (/^(?:hours?|hrs?)$/.test(last)) return 'h';
  if (/^(?:minutes?|mins?)$/.test(last)) return 'min';
  if (/^(?:seconds?|secs?|s)$/.test(last)) return 's';
  if (/^(?:ms|millis|milliseconds?)$/.test(last)) return 'ms';
  if (/^(?:percent|pct)$/.test(last)) return '%';
  return '';
}

/** Words that name a unit, not what it measures. */
const UNIT_WORDS = new Set([
  'day',
  'hour',
  'minute',
  'second',
  'ms',
  'percent',
  'pct',
  'h',
  's',
  'min',
]);

/** A code value as one number, when it is one. */
function numberOf(code: CodeEvidence): number | null {
  const value = codeValue(code);
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) {
    return Number(value);
  }
  return null;
}

// ── Locators ─────────────────────────────────────────────────────────

/** Where a statement or code line is, independent of generated ids. */
export function locatorOf(
  knowledge: Pick<Knowledge, 'passages'>,
  side: ConflictSide,
): EvidenceLocator {
  if (side.kind === 'code') {
    const { code } = side;
    return {
      itemId: code.itemId,
      locator: `${code.kind}:${code.symbol ?? ''}`,
      text: code.detail,
    };
  }
  const passage = knowledge.passages.get(side.statement.passageId);
  return {
    itemId: passage?.itemId ?? '',
    locator: passage?.locator ?? '',
    text: side.statement.sentence,
  };
}

const locatorKey = (locator: EvidenceLocator) => canonicalJson(locator);

/** A conflict's id from its two sides: the same whichever side is first. */
export function conflictId(a: EvidenceLocator, b: EvidenceLocator): string {
  return idOf('conflict', ...[locatorKey(a), locatorKey(b)].sort(byCodeUnits));
}

// ── Building ─────────────────────────────────────────────────────────

/** Rolled out to everyone, in a spec's words. */
const ROLLED_OUT =
  /\broll(?:ed|s|ing)?[- ]?out\b|\brollout\b|\b100\s?%|\ball users\b|\beveryone\b|\bremove[sd]? the [\w.]+ flag\b/i;

/**
 * Knowledge, indexed and related: statuses and effective times, supersession
 * (plan §4.4), conflicts with the user's decisions on them (§4.5), and
 * recorded answers (§4.6).
 */
export function relate(input: KnowledgeInput): Knowledge {
  const { set } = input;
  const releases = buildReleaseIndex(input.items);

  const issues = new Map<string, IssueInfo>();
  const changelogs = new Map<string, JiraChangelogContent['entries']>();
  for (const item of input.items) {
    if (item.kind === 'jira.issue') {
      const { key, project, summary, status, resolution, fixVersions } =
        item.content;
      issues.set(key, {
        key,
        project,
        summary,
        status: status.name,
        category: status.category,
        resolution,
        fixVersions: [...fixVersions].sort(byCodeUnits),
      });
    }
    if (item.kind === 'jira.changelog') {
      changelogs.set(
        item.content.issueKey,
        [...item.content.entries].sort(
          (a, b) => a.at - b.at || byCodeUnits(a.id, b.id),
        ),
      );
    }
  }

  const concepts = new Map(set.concepts.map((one) => [one.id, one]));
  const passages = new Map(set.passages.map((one) => [one.id, one]));
  const statements = new Map(set.statements.map((one) => [one.id, one]));
  const code = new Map(set.code.map((one) => [one.id, one]));

  const status = new Map<string, PassageStatus>();
  const time = new Map<string, EffectiveTime>();
  for (const passage of set.passages) {
    status.set(passage.id, passageStatus(passage, releases));
    time.set(passage.id, effectiveTime(passage, releases));
  }

  const conceptsOfPassage = new Map<string, Set<string>>();
  const addConcept = (passageId: string, conceptId: string) => {
    const one = conceptsOfPassage.get(passageId) ?? new Set<string>();
    one.add(conceptId);
    conceptsOfPassage.set(passageId, one);
  };
  for (const mention of set.mentions)
    addConcept(mention.passageId, mention.conceptId);
  const statementsOf = new Map<string, Statement[]>();
  for (const statement of set.statements) {
    for (const conceptId of new Set(
      statement.concepts.map((one) => one.conceptId),
    )) {
      push(statementsOf, conceptId, statement);
      addConcept(statement.passageId, conceptId);
    }
  }
  const codeOf = new Map<string, CodeEvidence[]>();
  for (const one of set.code) {
    for (const conceptId of one.conceptIds) push(codeOf, conceptId, one);
  }
  const passagesOf = new Map<string, Passage[]>();
  for (const passage of set.passages) {
    for (const conceptId of [...(conceptsOfPassage.get(passage.id) ?? [])].sort(
      byCodeUnits,
    )) {
      push(passagesOf, conceptId, passage);
    }
  }

  const statusOf = (statement: Statement) =>
    status.get(statement.passageId) ?? 'discussed';
  const timeOf = (statement: Statement) =>
    time.get(statement.passageId)?.at ?? 0;

  // Supersession (§4.4): among current statements sharing a subject concept
  // and a behaviour word or a quantity's unit, the newer replaces the older
  // for "now". Both are kept.
  const keysOf = (statement: Statement) =>
    new Set([
      ...statement.behaviour.map((word) => `b:${stem(word)}`),
      ...statement.quantities
        .filter((quantity) => quantity.unit)
        .map((quantity) => `u:${quantity.unit}`),
    ]);
  const shareKey = (a: Statement, b: Statement) => {
    const keys = keysOf(a);
    return [...keysOf(b)].some((key) => keys.has(key));
  };
  const supersededBy = new Map<string, string[]>();
  const supersedes = new Map<string, string[]>();
  const current = set.statements.filter((one) => CURRENT.has(statusOf(one)));
  const bySubject = new Map<string, Statement[]>();
  for (const statement of current) {
    for (const conceptId of new Set(
      statement.concepts
        .filter((one) => one.role === 'subject')
        .map((one) => one.conceptId),
    )) {
      push(bySubject, conceptId, statement);
    }
  }
  const pairs = new Set<string>();
  for (const conceptId of [...bySubject.keys()].sort(byCodeUnits)) {
    const list = bySubject.get(conceptId)!;
    for (const newer of list) {
      for (const older of list) {
        if (newer === older || timeOf(newer) <= timeOf(older)) continue;
        if (!shareKey(newer, older)) continue;
        const pair = `${newer.id}>${older.id}`;
        if (pairs.has(pair)) continue;
        pairs.add(pair);
        push(supersededBy, older.id, newer.id);
        push(supersedes, newer.id, older.id);
      }
    }
  }
  const newestFirst = (ids: string[]) =>
    ids.sort(
      (a, b) =>
        timeOf(statements.get(b)!) - timeOf(statements.get(a)!) ||
        byCodeUnits(a, b),
    );
  for (const list of supersededBy.values()) newestFirst(list);
  for (const list of supersedes.values()) newestFirst(list);

  // Conflicts (§4.5): current statements still standing that share a
  // concept and a behaviour word or unit but differ in polarity or value;
  // a spec's quantity against a constant in code; a spec that says it's
  // rolled out against a flag guard still in the code.
  const standing = current.filter((one) => !supersededBy.has(one.id));
  const knowledgeForLocators = { passages };
  const found = new Map<string, ConflictRecord>();
  const add = (
    a: ConflictSide,
    b: ConflictSide,
    reason: string,
    conceptIds: string[],
  ) => {
    const locators = {
      a: locatorOf(knowledgeForLocators, a),
      b: locatorOf(knowledgeForLocators, b),
    };
    const id = conflictId(locators.a, locators.b);
    if (found.has(id)) return;
    found.set(id, {
      id,
      state: 'proposed',
      reason,
      a,
      b,
      locators,
      conceptIds: [...new Set(conceptIds)].sort(byCodeUnits),
    });
  };
  const conceptsOf = (statement: Statement) =>
    new Set(statement.concepts.map((one) => one.conceptId));

  // Pairs are only looked for among statements on the same concept.
  const standingOn = new Map<string, Statement[]>();
  for (const statement of standing) {
    for (const conceptId of conceptsOf(statement)) {
      push(standingOn, conceptId, statement);
    }
  }
  for (const conceptId of [...standingOn.keys()].sort(byCodeUnits)) {
    const list = standingOn.get(conceptId)!;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        if (a.passageId === b.passageId) continue;
        const shared = [...conceptsOf(a)].filter((id) => conceptsOf(b).has(id));
        if (!shared.length) continue;
        const sharedBehaviour = a.behaviour
          .map(stem)
          .filter((word) => b.behaviour.map(stem).includes(word));
        if (sharedBehaviour.length && a.positive !== b.positive) {
          add(
            { kind: 'statement', statement: a },
            { kind: 'statement', statement: b },
            `one says it ${a.positive ? 'does' : "doesn't"}, the other that it ${b.positive ? 'does' : "doesn't"}`,
            shared,
          );
          continue;
        }
        for (const qa of a.quantities) {
          const qb = b.quantities.find(
            (one) => one.unit && one.unit === qa.unit && one.value !== qa.value,
          );
          if (!qb) continue;
          add(
            { kind: 'statement', statement: a },
            { kind: 'statement', statement: b },
            `${qa.text} vs ${qb.text}`,
            shared,
          );
          break;
        }
      }
    }
  }

  for (const statement of standing) {
    const ids = conceptsOf(statement);
    const words = stemsOf(statement.sentence);
    const head = [
      ...new Set(
        [...ids].sort(byCodeUnits).flatMap((id) => codeOf.get(id) ?? []),
      ),
    ].filter((one) => one.rev === 'HEAD');
    for (const one of head) {
      const shared = one.conceptIds.filter((id) => ids.has(id));
      if (!shared.length) continue;
      if (one.kind === 'value') {
        const unit = codeUnit(one.detail);
        const number = numberOf(one);
        if (!unit || number === null) continue;
        const named = identifierWords(one.detail)
          .filter(
            (word) =>
              !UNIT_WORDS.has(word) && !UNIT_WORDS.has(word.replace(/s$/, '')),
          )
          .some((word) => words.has(stem(word)));
        if (!named) continue;
        const quantity = statement.quantities.find(
          (q) => q.unit === unit && q.value !== number,
        );
        if (!quantity) continue;
        add(
          { kind: 'statement', statement },
          { kind: 'code', code: one },
          `${quantity.text} vs ${number}`,
          shared,
        );
      }
      if (
        one.kind === 'guard' &&
        statement.positive &&
        ROLLED_OUT.test(statement.sentence) &&
        statusOf(statement) !== 'does'
      ) {
        add(
          { kind: 'statement', statement },
          { kind: 'code', code: one },
          'rolled out according to Jira; still behind a flag in the code',
          shared,
        );
      }
    }
  }

  // The user's decisions, the latest per pair winning.
  const ordered = [...input.corrections].sort(
    (a, b) => a.at - b.at || byCodeUnits(a.id, b.id),
  );
  for (const { body } of ordered) {
    if (body.kind !== 'conflict') continue;
    const one = found.get(conflictId(body.a, body.b));
    if (!one) continue;
    const swapped = locatorKey(body.a) !== locatorKey(one.locators.a);
    const right =
      body.right && (swapped ? (body.right === 'a' ? 'b' : 'a') : body.right);
    one.state =
      body.decision === 'dismissed'
        ? 'dismissed'
        : right
          ? 'resolved'
          : 'confirmed';
    if (right && body.decision === 'confirmed') one.right = right;
    else delete one.right;
  }

  const recorded: RecordedAnswer[] = ordered.flatMap((correction) =>
    correction.body.kind === 'answer'
      ? [
          {
            id: `recorded:${correction.id}`,
            correction,
            body: correction.body,
          },
        ]
      : [],
  );

  const files = new Map<string, number>();
  for (const file of input.files ?? []) {
    files.set(file.id.replace(/^git:/, ''), file.occurredAt);
  }
  const repos = new Set<string>();
  for (const id of files.keys()) {
    const at = id.indexOf('#HEAD/');
    if (at > 0) repos.add(id.slice(0, at));
  }
  for (const one of set.code) if (one.rev === 'HEAD') repos.add(one.repo);

  const projects = input.projects
    ? [...input.projects]
    : [...new Set([...issues.values()].map((one) => one.project))];

  return {
    set,
    releases,
    concepts,
    passages,
    statements,
    code,
    issues,
    changelogs,
    status,
    time,
    conceptsOfPassage,
    statementsOf,
    codeOf,
    passagesOf,
    supersededBy,
    supersedes,
    conflicts: [...found.values()].sort((a, b) => byCodeUnits(a.id, b.id)),
    recorded,
    files,
    searched: {
      projects: projects.sort(byCodeUnits),
      issues: issues.size,
      repos: [...repos]
        .sort(byCodeUnits)
        .map((name) => ({ name, rev: 'HEAD' })),
      passages: set.passages.length,
    },
  };
}
