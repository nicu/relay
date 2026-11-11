// Messages between main (features/code-index.ts) and the code index's
// utility processes (worker.ts), in product knowledge's shape
// (knowledge/protocol.ts), so the same client (knowledge/projector.ts)
// calls them: each request names the index's file and one call; answers
// are `done`, `progress` while indexing, or `failed` in words.

import type { CodeQueryName } from './queries';
import type { CodeRepoInput } from './indexer';

export interface CodeFiles {
  index: string;
}

export type CodeCall =
  | { kind: 'index'; repos: CodeRepoInput[]; force: boolean }
  | { kind: 'lastRun' }
  | { kind: 'query'; query: CodeQueryName; params: unknown };
