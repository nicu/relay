// `demo.seed` (demo mode only): what a test needs that the demo never makes,
// stored as a sync or a tool would store it and announced, so a window reads
// it as it reads anything else. Tests run it from the window (e2e/helpers.ts
// `seed`) instead of writing SQLite under main (docs/testing.md).

import type { DemoSeed } from '../../shared/demo-seed';
import type { AppContext } from '../core/context';
import type { IssueRepository } from '../db/issues';
import type { McpRequestRepository } from '../db/mcp-requests';
import type { RulesRepository } from '../db/rules';

export interface DemoSeedDeps {
  issues: Pick<IssueRepository, 'restore'>;
  rules: Pick<RulesRepository, 'addAsk'>;
  requests: Pick<McpRequestRepository, 'create'>;
  now?: () => number;
}

/** Stores a seed. */
export function applyDemoSeed(seed: DemoSeed, deps: DemoSeedDeps): void {
  const now = deps.now ?? Date.now;
  for (const { list, keys } of seed.lists ?? []) {
    deps.issues.restore(
      list,
      keys.map((key, position) => ({ key, position, at: null })),
    );
  }
  for (const ask of seed.ruleAsks ?? []) {
    deps.rules.addAsk({ ...ask, createdAt: now(), resolvedAt: null });
  }
  for (const request of seed.mcpRequests ?? []) {
    deps.requests.create({ ...request, at: now() });
  }
}

export function registerDemoSeed(
  context: Pick<AppContext, 'commands'>,
  deps: DemoSeedDeps,
) {
  context.commands.handle('demo.seed', (seed) => {
    applyDemoSeed(seed, deps);
  });
}
