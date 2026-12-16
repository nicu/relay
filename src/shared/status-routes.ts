// Status routes (docs/plans/playbooks.md › Status routes): Jira lists only
// the moves from where an issue is, so a status several moves away (Backlog
// to Construction) is reached by walking the moves in between. Which moves
// exist is learned from what Relay has seen, never from the workflow's
// admin: the moves Jira listed for each issue it read, and every status
// change in the issues' history. Pure: main plans, the window shows it.

import type { IssueStatus } from './data/models';

/** A move seen: from one status to another (ids), on an issue of `type`. */
export interface StatusEdge {
  from: string;
  to: string;
  /** The issue type it was seen on (workflows differ per type). */
  type: string;
}

/** A status reached by a route: it, and the statuses passed through. */
export interface StatusRoute {
  to: IssueStatus;
  via: IssueStatus[];
}

/** The longest walk offered: more is likelier a wrong guess than a workflow. */
export const MAX_ROUTE_STEPS = 8;

/**
 * The shortest walk from `from` to every status the seen moves reach, as
 * the statuses passed through, the target last: one per status. Moves seen
 * on `type` first; only when they lead nowhere, the project's other types'.
 */
export function statusRoutes(
  edges: readonly StatusEdge[],
  from: string,
  type: string,
  maxSteps = MAX_ROUTE_STEPS,
): Map<string, string[]> {
  const own = shortestFrom(
    edges.filter((edge) => edge.type === type),
    from,
    maxSteps,
  );
  const any = shortestFrom(edges, from, maxSteps);
  for (const [to, path] of any) if (!own.has(to)) own.set(to, path);
  return own;
}

function shortestFrom(
  edges: readonly StatusEdge[],
  from: string,
  maxSteps: number,
): Map<string, string[]> {
  const next = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    const out = next.get(edge.from) ?? new Set<string>();
    out.add(edge.to);
    next.set(edge.from, out);
  }
  const paths = new Map<string, string[]>([[from, []]]);
  let frontier = [from];
  for (let step = 0; step < maxSteps && frontier.length > 0; step++) {
    const after: string[] = [];
    for (const at of frontier) {
      // Sorted, so the same moves always give the same route.
      for (const to of [...(next.get(at) ?? [])].sort()) {
        if (paths.has(to)) continue;
        paths.set(to, [...(paths.get(at) ?? []), to]);
        after.push(to);
      }
    }
    frontier = after;
  }
  paths.delete(from);
  return paths;
}

/** A route as statuses, named as far as known; null when one isn't. */
export function routeStatuses(
  path: readonly string[],
  named: ReadonlyMap<string, IssueStatus>,
): IssueStatus[] | null {
  const statuses = path.map((id) => named.get(id));
  return statuses.every((status) => status !== undefined)
    ? (statuses as IssueStatus[])
    : null;
}

/**
 * A route's row, shortly: `3 moves · via Refined`, how many moves and the
 * first status passed through (the whole walk is `routePath`).
 */
export function routeSummary(route: StatusRoute): string {
  const moves = route.via.length + 1;
  const count = `${moves} ${moves === 1 ? 'move' : 'moves'}`;
  const [first] = route.via;
  return first ? `${count} · via ${first.name}` : count;
}

/** `Backlog → Refined → Ready`: the whole walk, from where it is. */
export function routePath(from: IssueStatus, route: StatusRoute): string {
  return [from, ...route.via, route.to]
    .map((status) => status.name)
    .join(' → ');
}

/**
 * Routes in the order offered: the one to a status named as `namesake`
 * (a board column's title, any case) first, then fewest moves; else as given.
 */
export function orderRoutes(
  routes: readonly StatusRoute[],
  namesake?: string,
): StatusRoute[] {
  const named = (route: StatusRoute) =>
    namesake !== undefined &&
    route.to.name.toLocaleLowerCase() === namesake.toLocaleLowerCase()
      ? 0
      : 1;
  return [...routes].sort(
    (a, b) => named(a) - named(b) || a.via.length - b.via.length,
  );
}
