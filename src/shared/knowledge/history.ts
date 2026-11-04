// A concept's History (docs/plans/product-knowledge.md §6, §8): what was
// added, changed, ended, planned, rejected and moved, per release (else per
// month), newest first; and one release across concepts. Pure.

import type { ConceptHistory, HistoryChange, ReleaseRef } from './api';
import { byCodeUnits } from './hash';
import { codeText, type Knowledge } from './relate';
import { dayStart, utcDay } from './releases';
import {
  codeRelease,
  codeSource,
  codeTime,
  passageSource,
  releaseRef,
  statusOf,
  timeOf,
} from './views';
import type { CodeEvidence, Release, Statement } from './types';

interface Placed {
  change: HistoryChange;
  release: Release | null;
  at: number;
}

const ORDER: HistoryChange['kind'][] = [
  'changed',
  'added',
  'ended',
  'moved',
  'planned',
  'rejected',
];

const monthOf = (at: number) => utcDay(at).slice(0, 7);

function statementChanges(
  knowledge: Knowledge,
  statements: Statement[],
): Placed[] {
  const out: Placed[] = [];
  for (const statement of statements) {
    const status = statusOf(knowledge, statement);
    if (status === 'discussed') continue;
    const passage = knowledge.passages.get(statement.passageId);
    if (!passage) continue;
    const time = knowledge.time.get(statement.passageId);
    const placed = (change: Omit<HistoryChange, 'source' | 'statementId'>) =>
      out.push({
        change: {
          ...change,
          statementId: statement.id,
          source: passageSource(passage),
        },
        release: time?.release ?? null,
        at: timeOf(knowledge, statement),
      });
    if (status === 'planned')
      placed({ kind: 'planned', text: statement.sentence });
    else if (status === 'rejected')
      placed({ kind: 'rejected', text: statement.sentence });
    else {
      const replaced = knowledge.supersedes.get(statement.id)?.[0];
      if (replaced) {
        placed({
          kind: 'changed',
          text: statement.sentence,
          before: knowledge.statements.get(replaced)!.sentence,
        });
      } else placed({ kind: 'added', text: statement.sentence });
    }
  }
  return out;
}

/** Code across revisions: added where first seen, changed when its value moved, ended when its file lost it. */
function codeChanges(knowledge: Knowledge, code: CodeEvidence[]): Placed[] {
  const out: Placed[] = [];
  const order = (one: CodeEvidence) =>
    one.rev === 'HEAD' ? Infinity : codeTime(knowledge, one);
  // The revisions holding each file: `repo#rev/path` ids.
  const fileRevs = new Map<string, string[]>();
  for (const id of knowledge.files.keys()) {
    const match = /^([^#]+)#([^/]+)\/(.+)$/.exec(id);
    if (!match) continue;
    const key = `${match[1]}|${match[3]}`;
    fileRevs.set(key, [...(fileRevs.get(key) ?? []), match[2]]);
  }
  const byKey = new Map<string, CodeEvidence[]>();
  for (const one of code) {
    const key = `${one.repo}|${one.path}|${one.kind}|${one.detail}`;
    byKey.set(key, [...(byKey.get(key) ?? []), one]);
  }
  const placedAt = (one: CodeEvidence) => {
    const release = codeRelease(knowledge, one);
    return { release, at: codeTime(knowledge, one) };
  };
  for (const key of [...byKey.keys()].sort(byCodeUnits)) {
    const revs = byKey
      .get(key)!
      .sort((a, b) => order(a) - order(b) || byCodeUnits(a.rev, b.rev));
    let previous: CodeEvidence | null = null;
    for (const one of revs) {
      if (!previous) {
        out.push({
          change: {
            kind: 'added',
            text: codeText(one),
            source: codeSource(one),
          },
          ...placedAt(one),
        });
      } else if (codeText(previous) !== codeText(one)) {
        out.push({
          change: {
            kind: 'changed',
            text: codeText(one),
            before: codeText(previous),
            source: codeSource(one),
          },
          ...placedAt(one),
        });
      }
      previous = one;
    }
    // A later revision holding the file without it: it ended there.
    const last = revs.at(-1)!;
    const later = (fileRevs.get(`${last.repo}|${last.path}`) ?? [])
      .filter((rev) => rev !== last.rev && !revs.some((one) => one.rev === rev))
      .map((rev) => ({ ...last, rev }))
      .filter((one) => order(one) > order(last))
      .sort((a, b) => order(a) - order(b) || byCodeUnits(a.rev, b.rev));
    if (later[0]) {
      out.push({
        change: {
          kind: 'ended',
          text: codeText(last),
          source: codeSource(last),
        },
        ...placedAt(later[0]),
      });
    }
  }
  return out;
}

/** Fix Version moves on these issues, from their changelogs: `TRV-61: 2.4.0 → 2.5.0`. */
function moves(knowledge: Knowledge, issueKeys: string[]): Placed[] {
  const out: Placed[] = [];
  for (const key of issueKeys) {
    const entries = (knowledge.changelogs.get(key) ?? []).filter(
      (one) => one.field === 'Fix Version',
    );
    const byHistory = new Map<string, typeof entries>();
    for (const entry of entries)
      byHistory.set(entry.id, [...(byHistory.get(entry.id) ?? []), entry]);
    for (const [, group] of byHistory) {
      const from = group.find((one) => one.from)?.from ?? null;
      const to = group.find((one) => one.to)?.to ?? null;
      if (!from || !to || from === to) continue;
      const project = knowledge.issues.get(key)?.project;
      out.push({
        change: {
          kind: 'moved',
          text: `${key}: ${from} → ${to}`,
          before: from,
          source: {
            kind: 'issue',
            label: `${key} · Fix version`,
            issueKey: key,
          },
        },
        release: (project && knowledge.releases.find(to, { project })) || null,
        at: group[0].at,
      });
    }
  }
  return out;
}

function grouped(knowledge: Knowledge, placed: Placed[]): ConceptHistory {
  const groups = new Map<
    string,
    {
      label: string;
      release: ReleaseRef | null;
      at: number;
      changes: HistoryChange[];
      id: string;
    }
  >();
  for (const one of placed) {
    const id = one.release ? one.release.id : `month:${monthOf(one.at)}`;
    const group = groups.get(id) ?? {
      id,
      label: one.release ? one.release.name : monthOf(one.at),
      release: releaseRef(one.release),
      at: one.release
        ? (knowledge.releases.timeOf(one.release) ?? Infinity)
        : dayStart(`${monthOf(one.at)}-01`),
      changes: [],
    };
    groups.set(id, group);
    group.changes.push(one.change);
  }
  return {
    groups: [...groups.values()]
      .sort(
        (a, b) =>
          b.at - a.at ||
          byCodeUnits(a.label, b.label) ||
          byCodeUnits(a.id, b.id),
      )
      .map(({ label, release, changes }) => ({
        label,
        release,
        changes: changes.sort(
          (a, b) =>
            ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
            byCodeUnits(a.text, b.text) ||
            byCodeUnits(a.source.label, b.source.label),
        ),
      })),
  };
}

/** Issues a concept's statements or passages come from. */
function issuesOf(knowledge: Knowledge, conceptId?: string): string[] {
  const passages = conceptId
    ? (knowledge.passagesOf.get(conceptId) ?? [])
    : knowledge.set.passages;
  return [
    ...new Set(
      passages.flatMap((one) =>
        one.context.issue ? [one.context.issue.key] : [],
      ),
    ),
  ].sort(byCodeUnits);
}

function changesOf(knowledge: Knowledge, conceptId?: string): Placed[] {
  const statements = conceptId
    ? (knowledge.statementsOf.get(conceptId) ?? [])
    : knowledge.set.statements;
  const code = conceptId
    ? (knowledge.codeOf.get(conceptId) ?? [])
    : knowledge.set.code;
  return [
    ...statementChanges(knowledge, statements),
    ...codeChanges(knowledge, code),
    ...moves(knowledge, issuesOf(knowledge, conceptId)),
  ];
}

/** A concept's History, newest group first. */
export function conceptHistory(
  knowledge: Knowledge,
  conceptId: string,
): ConceptHistory {
  if (!knowledge.concepts.has(conceptId)) return { groups: [] };
  return grouped(knowledge, changesOf(knowledge, conceptId));
}

/** What changed in one release, across concepts. */
export function releaseHistory(
  knowledge: Knowledge,
  project: string,
  name: string,
): ConceptHistory {
  const release = knowledge.releases.find(name, { project });
  if (!release) return { groups: [] };
  return grouped(
    knowledge,
    changesOf(knowledge).filter((one) => one.release?.id === release.id),
  );
}
