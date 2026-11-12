import {
  KNOWLEDGE_IDLE,
  type KnowledgeStatus,
} from '../../shared/knowledge/api';
import { useStore } from './useStore';

/** Product knowledge's indexing (store `knowledge.status`), idle until main says. */
export function useKnowledgeStatus(): KnowledgeStatus {
  return useStore('knowledge.status') ?? KNOWLEDGE_IDLE;
}
