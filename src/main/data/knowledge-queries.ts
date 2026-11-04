// Product knowledge's reads (docs/plans/product-knowledge.md §5, §8): the
// projection, the log's versions, changelogs, tags and commits, and the
// corrections, related once per index run and cached by its id; every
// view and answer is a pure function of that (src/shared/knowledge/).

import { answer } from '../../shared/knowledge/answer';
import { conceptHistory, releaseHistory } from '../../shared/knowledge/history';
import { readQuestion, termIndex } from '../../shared/knowledge/question';
import { relate, type Knowledge } from '../../shared/knowledge/relate';
import {
  conceptList,
  conceptPage,
  conflictList,
  discussed,
  evidenceDetail,
} from '../../shared/knowledge/views';
import type { Concept, ItemKind } from '../../shared/knowledge/types';
import { searchExpression, type KnowledgeRepository } from '../db/knowledge';
import type { Queries } from './queries';

export type KnowledgeQueryName = Extract<keyof Queries, `knowledge${string}`>;

/** The log's items that knowledge reads beside the projection. */
const ITEM_KINDS: readonly ItemKind[] = [
  'jira.issue',
  'jira.version',
  'jira.changelog',
  'git.tag',
  'git.commit',
];

/** Most passages BM25 hands an answer. */
const HITS = 50;

export interface KnowledgeQueryDeps {
  repository: KnowledgeRepository;
  /** Now, for month names in questions ("before June"). */
  now?: () => number;
  /** The projects knowledge reads; default: the projects its issues are in. */
  projects?: () => readonly string[];
}

interface Indexed {
  key: string;
  knowledge: Knowledge;
  terms: Map<string, Concept[]>;
  syncedAt: number | null;
}

export function createKnowledgeQueries(
  deps: KnowledgeQueryDeps,
): Pick<Queries, KnowledgeQueryName> {
  const now = deps.now ?? Date.now;
  let cached: Indexed | null = null;

  /** Knowledge as the last index run left it, related once per run. */
  const current = (): Indexed => {
    const run = deps.repository.lastRun();
    const projects = deps.projects?.();
    const key = `${run?.id ?? 0}|${projects?.join(',') ?? ''}`;
    if (cached?.key === key) return cached;
    const knowledge = relate({
      set: run
        ? deps.repository.readProjection()
        : {
            concepts: [],
            passages: [],
            mentions: [],
            statements: [],
            code: [],
          },
      items: deps.repository.latestItemsOfKind(ITEM_KINDS),
      corrections: deps.repository.corrections(),
      files: deps.repository.itemStamps('git.file'),
      projects,
    });
    cached = {
      key,
      knowledge,
      terms: termIndex(knowledge.set.concepts),
      syncedAt: run?.finishedAt ?? null,
    };
    return cached;
  };

  const snapshot = <T>(read: (indexed: Indexed) => T) => {
    const indexed = current();
    return { data: read(indexed), syncedAt: indexed.syncedAt };
  };

  return {
    knowledgeConcepts: (params) =>
      snapshot(({ knowledge }) => conceptList(knowledge, params)),
    knowledgeConcept: ({ id }) =>
      snapshot(({ knowledge }) => conceptPage(knowledge, id)),
    knowledgeHistory: ({ id }) =>
      snapshot(({ knowledge }) => conceptHistory(knowledge, id)),
    knowledgeDiscussed: ({ id }) =>
      snapshot(({ knowledge }) => discussed(knowledge, id)),
    knowledgeRelease: ({ project, name }) =>
      snapshot(({ knowledge }) => releaseHistory(knowledge, project, name)),
    knowledgeEvidence: ({ id }) =>
      snapshot(({ knowledge }) => evidenceDetail(knowledge, id)),
    knowledgeAsk: ({ question, reading }) =>
      snapshot(({ knowledge, terms }) => {
        const read =
          reading ??
          readQuestion(
            question,
            { concepts: knowledge.set.concepts, now: now() },
            terms,
          );
        const names = read.concepts.flatMap((one) => {
          const concept = knowledge.concepts.get(one.id);
          return concept ? [concept.name, ...concept.aliases] : [];
        });
        const match = searchExpression([...read.words, ...names]);
        const hits = match ? deps.repository.searchPassages(match, HITS) : [];
        return answer(question, read, knowledge, { hits });
      }),
    knowledgeConflicts: (params) =>
      snapshot(({ knowledge }) => conflictList(knowledge, params)),
  };
}
