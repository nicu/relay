// `demo.seed` (demo mode only): what a test needs that the demo never makes,
// stored as a sync or a tool would store it and announced, so a window reads
// it as it reads anything else. Tests run it from the window (e2e/helpers.ts
// `seed`) instead of writing SQLite under main (docs/testing.md).

import type { DemoSeed } from '../../shared/demo-seed';
import { topics, type Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import type { IssueRepository } from '../db/issues';
import type { McpRequestRepository } from '../db/mcp-requests';
import type { RulesRepository } from '../db/rules';

export interface DemoSeedDeps {
  issues: Pick<IssueRepository, 'restore'>;
  rules: Pick<RulesRepository, 'addAsk'>;
  requests: Pick<McpRequestRepository, 'create'>;
  changed: (touched: Topic[]) => void;
  now?: () => number;
}

/** Stores a seed and says which topics it touched. */
export function applyDemoSeed(seed: DemoSeed, deps: DemoSeedDeps): Topic[] {
  const now = deps.now ?? Date.now;
  const touched = new Set<Topic>();
  for (const { list, keys } of seed.lists ?? []) {
    deps.issues.restore(
      list,
      keys.map((key, position) => ({ key, position, at: null })),
    );
    touched.add(topics.list(list));
  }
  for (const ask of seed.ruleAsks ?? []) {
    deps.rules.addAsk({ ...ask, createdAt: now(), resolvedAt: null });
    touched.add(topics.inbox());
  }
  for (const request of seed.mcpRequests ?? []) {
    deps.requests.create({ ...request, at: now() });
    touched.add(topics.requests());
  }
  return [...touched];
}

export function registerDemoSeed(
  context: Pick<AppContext, 'commands'>,
  deps: DemoSeedDeps,
) {
  context.commands.handle('demo.seed', (seed) => {
    const touched = applyDemoSeed(seed, deps);
    if (touched.length > 0) deps.changed(touched);
  });
}
