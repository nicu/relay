// Status routes (docs/plans/playbooks.md › Status routes): a status
// several moves away, reached by walking the moves in between, learned from
// what Relay has seen (`status-graph.ts`). `issues.routes` says what's
// reachable and through what; `issues.moveTo` moves there: one move as
// `issues.move` does, else the route, queued as one change that the outbox
// walks in Jira from wherever the issue is then.

import type { IssueStatus } from '../../shared/data/models';
import {
  routeStatuses,
  statusRoutes,
  type StatusRoute,
} from '../../shared/status-routes';
import type { AppContext } from '../core/context';
import type { StatusGraph } from '../db/status-graph';
import type { Write } from '../data/mutations';

export function registerStatusRoutes(
  context: AppContext,
  deps: {
    write: Write;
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

  commands.handle('issues.moveTo', async ({ key, statusId }, origin) => {
    const issueKey = key.toUpperCase();
    const move = async () =>
      (await commands.run(
        'issues.move',
        { key: issueKey, statusId },
        origin.window,
      )) ?? { state: 'gone' as const };
    // One move away: a move as any other.
    if ((deps.directMoves(issueKey) ?? []).some((one) => one.id === statusId))
      return move();
    const route = routesOf(issueKey).find((one) => one.to.id === statusId);
    // No route seen: Jira decides (`issues.move` reads its moves now).
    if (!route) return move();
    deps.write(
      'issueTransition',
      { key: issueKey, statusId, via: route.via },
      { record: !!origin.window },
    );
    return { state: 'moved' as const, via: route.via };
  });
}
