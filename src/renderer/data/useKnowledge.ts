import type {
  Answer,
  Cited,
  ConceptHistory,
  ConceptPage,
  ConceptSummary,
  ConflictView,
  EvidenceDetail,
  QuestionReading,
} from '../../shared/knowledge/api';
import { useDataQuery, type ReadResult } from './useDataQuery';

// Product knowledge's reads (docs/plans/product-knowledge.md §8). All local:
// an index run or a correction changes the `knowledge` topic, and they read
// again.

const ALL = { all: true };
const LISTED = {};

/** Concepts, accepted and proposed; `all` adds rejected ones (the Glossary). */
export function useKnowledgeConcepts(
  all = false,
): ReadResult<ConceptSummary[]> {
  return useDataQuery('knowledgeConcepts', all ? ALL : LISTED);
}

/** One concept's page (its Now tab); null when it's gone. */
export function useKnowledgeConcept(
  id: string,
): ReadResult<ConceptPage | null> {
  return useDataQuery('knowledgeConcept', { id });
}

export function useKnowledgeHistory(id: string): ReadResult<ConceptHistory> {
  return useDataQuery('knowledgeHistory', { id });
}

export function useKnowledgeDiscussed(id: string): ReadResult<Cited[]> {
  return useDataQuery('knowledgeDiscussed', { id });
}

/** What changed in one release, across concepts. */
export function useKnowledgeRelease(
  project: string,
  name: string,
): ReadResult<ConceptHistory> {
  return useDataQuery('knowledgeRelease', { project, name });
}

/** A statement or code evidence, whole; null when it's gone. */
export function useKnowledgeEvidence(
  id: string,
): ReadResult<EvidenceDetail | null> {
  return useDataQuery('knowledgeEvidence', { id });
}

/** A question answered from evidence; `reading` replaces how it'd be read. */
export function useKnowledgeAnswer(
  question: string,
  reading?: QuestionReading,
): ReadResult<Answer> {
  return useDataQuery(
    'knowledgeAsk',
    reading ? { question, reading } : { question },
  );
}

/** Conflicts across concepts, or one concept's; dismissed ones with `all`. */
export function useKnowledgeConflicts(
  params: { conceptId?: string; all?: boolean } = LISTED,
): ReadResult<ConflictView[]> {
  return useDataQuery('knowledgeConflicts', params);
}
