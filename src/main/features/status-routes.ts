// Status routes (docs/plans/playbooks.md › Status routes): a status
// several moves away, reached by walking the moves in between, learned from
// what Relay has seen (`status-graph.ts`). `issues.routes` says what's
// reachable and through what; `issues.move` walks a route when its target
// is one (features/write-commands.ts).

import type { IssueStatus } from '../../shared/data/models';
import {
  routeStatuses,
  statusRoutes,
  type StatusRoute,
} from '../../shared/status-routes';
import type { AppContext } from '../core/context';
import type { StatusGraph } from '../db/status-graph';

export function registerStatusRoutes(
  context: AppContext,
  deps: {
    graph: StatusGraph;
    /** The stored issue's project, type and status. */
    issue: (
      key: string,
    ) => { projectKey: string; type: string; status: IssueStatus } | null;
    /** The moves Jira listed from where it is, as last read; null: never read. */
    directMoves: (key: string) => IssueStatus[] | null;
  },
) {
  const { commands } = context;

  /** Every status a route reaches from where `key` is, but its direct moves. */
  const routesOf = (key: string): StatusRoute[] => {
    const issue = deps.issue(key.toUpperCase());
    if (!issue) return [];
    const direct = new Set(
      (deps.directMoves(key.toUpperCase()) ?? []).map((status) => status.id),
    );
    const named = deps.graph.statuses(issue.projectKey);
    const paths = statusRoutes(
      deps.graph.edges(issue.projectKey),
      issue.status.id,
      issue.type,
    );
    const routes: StatusRoute[] = [];
    for (const [to, path] of paths) {
      if (direct.has(to) || path.length < 2) continue;
      const statuses = routeStatuses(path, named);
      if (!statuses) continue;
      routes.push({ to: statuses.at(-1)!, via: statuses.slice(0, -1) });
    }
    return routes.sort((a, b) => a.via.length - b.via.length);
  };

  commands.handle('issues.routes', ({ key }) => ({ routes: routesOf(key) }));
}
