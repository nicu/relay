import { CODE_INDEX_IDLE, type CodeIndexStatus } from '../../shared/code/types';
import {
  KNOWLEDGE_IDLE,
  type KnowledgeStatus,
} from '../../shared/knowledge/api';
import { useStore } from './useStore';

/** Product knowledge's indexing (store `knowledge.status`), idle until main says. */
export function useKnowledgeStatus(): KnowledgeStatus {
  return useStore('knowledge.status') ?? KNOWLEDGE_IDLE;
}

/** The code index's run (store `code.status`), idle until main says. */
export function useCodeIndexStatus(): CodeIndexStatus {
  return useStore('code.status') ?? CODE_INDEX_IDLE;
}
