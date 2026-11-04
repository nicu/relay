// What product knowledge's queries return (docs/plans/product-knowledge.md
// §8), built from related knowledge: statements, code, citations,
// conflicts, concepts, a concept's page and Discussed tab, and one piece of
// evidence whole. Pure: the same knowledge gives the same views.

import type {
  Cited,
  CodeView,
  ConceptCounts,
  ConceptPage,
  ConceptSummary,
  ConflictView,
  EvidenceDetail,
  ReleaseRef,
  SourceRef,
  StatementView,
} from './api';
import { conceptKey } from './concepts';
import { byCodeUnits } from './hash';
import {
  CURRENT,
  codeText,
  type ConflictRecord,
  type ConflictSide,
  type Knowledge,
  type RecordedAnswer,
} from './relate';
import type {
  CodeEvidence,
  Passage,
  PassageStatus,
  Release,
  Statement,
} from './types';

export const releaseRef = (release: Release | null): ReleaseRef | null =>
  release && {
    name: release.name,
    date: release.date,
    released: release.released,
  };

const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** Where a passage came from (`TRV-52 · Acceptance criteria`, `9c1d2e0 · relay-web`). */
export function passageSource(passage: Passage): SourceRef {
  const comment = /^jira:([^#]+)#comment\/(.+)$/.exec(passage.itemId);
  if (comment) {
    return {
      kind: 'comment',
      label: `${comment[1]} · Comment`,
      issueKey: comment[1],
      commentId: comment[2],
    };
  }
  const issue = /^jira:([^#/]+)$/.exec(passage.itemId);
  if (issue) {
    const place =
      passage.headingPath.at(-1) ??
      (passage.kind === 'summary' ? 'Summary' : 'Description');
    return {
      kind: 'issue',
      label: `${issue[1]} · ${place}`,
      issueKey: issue[1],
    };
  }
  const commit = /^git:([^@#]+)@(.+)$/.exec(passage.itemId);
  if (commit) {
    return {
      kind: 'commit',
      label: `${commit[2].slice(0, 7)} · ${commit[1]}`,
      repo: commit[1],
      sha: commit[2],
    };
  }
  const file = /^git:([^#]+)#([^/]+)\/(.+)$/.exec(passage.itemId);
  if (file) {
    const heading = passage.headingPath.at(-1);
    return {
      kind: passage.kind === 'code-comment' ? 'code' : 'doc',
      label: heading ? `${basename(file[3])} · ${heading}` : basename(file[3]),
      repo: file[1],
      path: file[3],
    };
  }
  return { kind: 'doc', label: passage.itemId };
}

/** Where code evidence is (`redirect.ts:12`). */
export const codeSource = (code: CodeEvidence): SourceRef => ({
  kind: 'code',
  label: `${basename(code.path)}:${code.line}`,
  repo: code.repo,
  path: code.path,
  line: code.line,
});

const authorOf = (passage: Passage | undefined) =>
  passage?.author ? (passage.author.name ?? passage.author.value) : null;

export const statusOf = (
  knowledge: Knowledge,
  statement: Pick<Statement, 'passageId'>,
): PassageStatus => knowledge.status.get(statement.passageId) ?? 'discussed';

export const timeOf = (
  knowledge: Knowledge,
  statement: Pick<Statement, 'passageId'>,
) => knowledge.time.get(statement.passageId)?.at ?? 0;

/** Whether a statement is current and nothing replaced it. */
export const standing = (knowledge: Knowledge, statement: Statement) =>
  CURRENT.has(statusOf(knowledge, statement)) &&
  !knowledge.supersededBy.has(statement.id);

export function statementView(
  knowledge: Knowledge,
  statement: Statement,
): StatementView {
  const passage = knowledge.passages.get(statement.passageId);
  const time = knowledge.time.get(statement.passageId);
  return {
    id: statement.id,
    sentence: statement.sentence,
    status: statusOf(knowledge, statement),
    modality: statement.modality,
    positive: statement.positive,
    quantities: statement.quantities,
    kind: statement.kind,
    conceptIds: [...new Set(statement.concepts.map((one) => one.conceptId))],
    source: passage
      ? passageSource(passage)
      : { kind: 'doc', label: statement.passageId },
    author: authorOf(passage),
    at: time?.at ?? 0,
    release: releaseRef(time?.release ?? null),
    supersededBy: knowledge.supersededBy.get(statement.id)?.[0] ?? null,
  };
}

/** The release a code revision is, when it's a tag. */
export const codeRelease = (knowledge: Knowledge, code: CodeEvidence) =>
  code.rev === 'HEAD'
    ? null
    : (knowledge.releases.find(code.rev, { repo: code.repo }) ?? null);

/** When code was read at its revision: the tag's release, else the file's time. */
export function codeTime(knowledge: Knowledge, code: CodeEvidence): number {
  const release = codeRelease(knowledge, code);
  const at = release && knowledge.releases.timeOf(release);
  return (
    at ?? knowledge.files.get(`${code.repo}#${code.rev}/${code.path}`) ?? 0
  );
}

export function codeView(code: CodeEvidence): CodeView {
  return {
    id: code.id,
    kind: code.kind,
    text: codeText(code),
    repo: code.repo,
    rev: code.rev,
    path: code.path,
    line: code.line,
    symbol: code.symbol,
    conceptIds: code.conceptIds,
    source: codeSource(code),
  };
}

/** A citation, numbered later; `highlight` filled by the answer. */
export type Uncited = Omit<Cited, 'n'>;

export function citeStatement(
  knowledge: Knowledge,
  statement: Statement,
): Uncited {
  const view = statementView(knowledge, statement);
  return {
    kind: 'statement',
    id: statement.id,
    status: view.status,
    quote: statement.sentence,
    highlight: [],
    source: view.source,
    author: view.author,
    at: view.at,
    release: view.release,
  };
}

export function citePassage(knowledge: Knowledge, passage: Passage): Uncited {
  const time = knowledge.time.get(passage.id);
  return {
    kind: 'passage',
    id: passage.id,
    status: knowledge.status.get(passage.id) ?? 'discussed',
    quote: passage.text,
    highlight: [],
    source: passageSource(passage),
    author: authorOf(passage),
    at: time?.at ?? passage.writtenAt,
    release: releaseRef(time?.release ?? null),
  };
}

export function citeCode(knowledge: Knowledge, code: CodeEvidence): Uncited {
  return {
    kind: 'code',
    id: code.id,
    status: code.rev === 'HEAD' ? 'does' : 'shipped',
    quote: codeText(code),
    highlight: [],
    source: codeSource(code),
    author: null,
    at: codeTime(knowledge, code),
    release: releaseRef(codeRelease(knowledge, code)),
  };
}

export const citeRecorded = (recorded: RecordedAnswer): Uncited => ({
  kind: 'recorded',
  id: recorded.id,
  status: 'recorded',
  quote: recorded.body.text,
  highlight: [],
  source: { kind: 'recorded', label: recorded.body.source },
  author: recorded.correction.by,
  at: recorded.correction.at,
  release: null,
});

export const citeSide = (knowledge: Knowledge, side: ConflictSide): Uncited =>
  side.kind === 'code'
    ? citeCode(knowledge, side.code)
    : citeStatement(knowledge, side.statement);

export function conflictView(
  knowledge: Knowledge,
  conflict: ConflictRecord,
  numbers: { a: number; b: number } = { a: 1, b: 2 },
): ConflictView {
  return {
    id: conflict.id,
    state: conflict.state,
    reason: conflict.reason,
    a: { ...citeSide(knowledge, conflict.a), n: numbers.a },
    b: { ...citeSide(knowledge, conflict.b), n: numbers.b },
    conceptIds: conflict.conceptIds,
    locators: conflict.locators,
    ...(conflict.right && { right: conflict.right }),
  };
}

const sideId = (side: ConflictSide) =>
  side.kind === 'code' ? side.code.id : side.statement.id;

/** Whether a conflict still stands: proposed or confirmed, not dismissed or resolved. */
export const active = (conflict: ConflictRecord) =>
  conflict.state === 'proposed' || conflict.state === 'confirmed';

/** Conflicts, a concept's or all; dismissed and resolved ones only with `all`. */
export function conflictList(
  knowledge: Knowledge,
  options: { conceptId?: string; all?: boolean } = {},
): ConflictView[] {
  return knowledge.conflicts
    .filter((one) => (options.all ? true : one.state !== 'dismissed'))
    .filter(
      (one) => !options.conceptId || one.conceptIds.includes(options.conceptId),
    )
    .map((one) => conflictView(knowledge, one));
}

// ── Concepts ─────────────────────────────────────────────────────────

const NO_COUNTS: ConceptCounts = {
  shipped: 0,
  pending: 0,
  planned: 0,
  rejected: 0,
  discussed: 0,
  does: 0,
  code: 0,
  conflicts: 0,
};

export function conceptSummary(
  knowledge: Knowledge,
  id: string,
): ConceptSummary | null {
  const concept = knowledge.concepts.get(id);
  if (!concept) return null;
  const counts = { ...NO_COUNTS };
  let changedAt: number | null = null;
  for (const statement of knowledge.statementsOf.get(id) ?? []) {
    const at = timeOf(knowledge, statement);
    changedAt = changedAt === null ? at : Math.max(changedAt, at);
    if (knowledge.supersededBy.has(statement.id)) continue;
    counts[statusOf(knowledge, statement)]++;
  }
  counts.code = (knowledge.codeOf.get(id) ?? []).filter(
    (one) => one.rev === 'HEAD',
  ).length;
  counts.conflicts = knowledge.conflicts.filter(
    (one) => active(one) && one.conceptIds.includes(id),
  ).length;
  return {
    id,
    name: concept.name,
    aliases: concept.aliases,
    parents: concept.parents,
    state: concept.state,
    origins: concept.origins,
    paths: concept.paths,
    counts,
    changedAt,
  };
}

/** Concepts by name; `filter` matches names and aliases, `all` adds rejected ones. */
export function conceptList(
  knowledge: Knowledge,
  options: { filter?: string; all?: boolean } = {},
): ConceptSummary[] {
  const needle = options.filter ? conceptKey(options.filter) : '';
  return knowledge.set.concepts
    .filter((concept) => options.all || concept.state !== 'rejected')
    .filter(
      (concept) =>
        !needle ||
        [concept.name, ...concept.aliases].some((term) =>
          conceptKey(term).includes(needle),
        ),
    )
    .map((concept) => conceptSummary(knowledge, concept.id)!)
    .sort(
      (a, b) =>
        byCodeUnits(a.name.toLowerCase(), b.name.toLowerCase()) ||
        byCodeUnits(a.id, b.id),
    );
}

const newestFirst = (
  a: { at: number; id: string },
  b: { at: number; id: string },
) => b.at - a.at || byCodeUnits(a.id, b.id);

/** A concept's Now tab: current statements by status, its code at HEAD, its conflicts. */
export function conceptPage(
  knowledge: Knowledge,
  id: string,
): ConceptPage | null {
  const summary = conceptSummary(knowledge, id);
  const concept = knowledge.concepts.get(id);
  if (!summary || !concept) return null;
  const views = (knowledge.statementsOf.get(id) ?? [])
    .filter((one) => !knowledge.supersededBy.has(one.id))
    .map((one) => statementView(knowledge, one));
  const now = (['shipped', 'pending', 'planned'] as const).map((status) => ({
    status,
    statements: views
      .filter(
        (view) =>
          view.status === status ||
          (status === 'shipped' && view.status === 'does'),
      )
      .sort(newestFirst),
  }));
  return {
    concept: { ...summary, paths: concept.paths },
    now,
    code: (knowledge.codeOf.get(id) ?? [])
      .filter((one) => one.rev === 'HEAD')
      .map(codeView)
      .sort(
        (a, b) =>
          byCodeUnits(a.path, b.path) ||
          a.line - b.line ||
          byCodeUnits(a.id, b.id),
      ),
    conflicts: conflictList(knowledge, { conceptId: id }),
  };
}

/** A concept's Discussed tab: comments about it, newest first. */
export function discussed(knowledge: Knowledge, id: string): Cited[] {
  return (knowledge.passagesOf.get(id) ?? [])
    .filter((passage) => knowledge.status.get(passage.id) === 'discussed')
    .map((passage) => citePassage(knowledge, passage))
    .sort(newestFirst)
    .map((one, index) => ({ ...one, n: index + 1 }));
}

// ── Evidence ─────────────────────────────────────────────────────────

/** A statement or code evidence, whole, for the side panel; null when gone. */
export function evidenceDetail(
  knowledge: Knowledge,
  id: string,
): EvidenceDetail | null {
  const statement = knowledge.statements.get(id);
  const code = knowledge.code.get(id);
  if (!statement && !code) return null;
  const conceptIds = statement
    ? [...new Set(statement.concepts.map((one) => one.conceptId))]
    : code!.conceptIds;
  const passage = statement && knowledge.passages.get(statement.passageId);
  const view = (statementId: string) =>
    statementView(knowledge, knowledge.statements.get(statementId)!);
  const supersededBy =
    statement && knowledge.supersededBy.get(statement.id)?.[0];
  return {
    statement: statement ? statementView(knowledge, statement) : null,
    code: code ? codeView(code) : null,
    passage: passage
      ? {
          text: passage.text,
          headingPath: passage.headingPath,
          span: [statement.start, statement.end],
        }
      : null,
    supersedes: statement
      ? (knowledge.supersedes.get(statement.id) ?? []).map(view)
      : [],
    supersededBy: supersededBy ? view(supersededBy) : null,
    conflicts: knowledge.conflicts
      .filter((one) => sideId(one.a) === id || sideId(one.b) === id)
      .map((one) => conflictView(knowledge, one)),
    concepts: conceptIds.flatMap((conceptId) => {
      const concept = knowledge.concepts.get(conceptId);
      return concept ? [{ id: concept.id, name: concept.name }] : [];
    }),
  };
}
