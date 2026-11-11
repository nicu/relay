// Queries over the code graph (docs/plans/code-index.md › Graph queries),
// pure: the same in the index's worker (over code.db), in the Assistant's
// tools, in MCP and in tests (over a graph in memory). Diagrams build on
// these: neighbours, paths between two nodes, a subgraph by filter, and a
// trace (callers or callees as a tree).
//
// Every query reads through `GraphSource`, so a large graph stays in its
// database and only what a query walks is read.

import type {
  CodeEdge,
  CodeGraph,
  CodeNode,
  EdgeKind,
  EdgeMethod,
  NodeKind,
} from './types';

/** What graph queries read: a node, and the edges out of or into it. */
export interface GraphSource {
  node(id: string): CodeNode | undefined;
  out(id: string): CodeEdge[];
  in(id: string): CodeEdge[];
}

/** A graph held in memory as a source. */
export function memoryGraph(graph: CodeGraph): GraphSource {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const outs = new Map<string, CodeEdge[]>();
  const ins = new Map<string, CodeEdge[]>();
  for (const edge of graph.edges) {
    push(outs, edge.from, edge);
    push(ins, edge.to, edge);
  }
  return {
    node: (id) => nodes.get(id),
    out: (id) => outs.get(id) ?? [],
    in: (id) => ins.get(id) ?? [],
  };
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export type Direction = 'out' | 'in' | 'both';

export interface WalkOptions {
  direction?: Direction;
  /** Only edges of these kinds; all when left out. */
  kinds?: readonly EdgeKind[];
  /** Only edges found these ways; all when left out. */
  methods?: readonly EdgeMethod[];
}

/** The edges a walk follows from `id`, each with the node at its other end. */
export function steps(
  source: GraphSource,
  id: string,
  { direction = 'out', kinds, methods }: WalkOptions = {},
): { edge: CodeEdge; other: string; direction: 'out' | 'in' }[] {
  const keep = (edge: CodeEdge) =>
    (!kinds || kinds.includes(edge.kind)) &&
    (!methods || methods.includes(edge.method));
  const out =
    direction === 'in'
      ? []
      : source
          .out(id)
          .filter(keep)
          .map((edge) => ({ edge, other: edge.to, direction: 'out' as const }));
  const into =
    direction === 'out'
      ? []
      : source
          .in(id)
          .filter(keep)
          .map((edge) => ({
            edge,
            other: edge.from,
            direction: 'in' as const,
          }));
  return [...out, ...into];
}

/** Nodes within `depth` steps of `id` (not itself), nearest first, each with its distance. */
export function neighbours(
  source: GraphSource,
  id: string,
  options: WalkOptions & { depth?: number } = {},
): { node: CodeNode; distance: number }[] {
  const depth = options.depth ?? 1;
  const seen = new Map<string, number>([[id, 0]]);
  let frontier = [id];
  for (let distance = 1; distance <= depth && frontier.length > 0; distance++) {
    const next: string[] = [];
    for (const at of frontier)
      for (const { other } of steps(source, at, options))
        if (!seen.has(other)) {
          seen.set(other, distance);
          next.push(other);
        }
    frontier = next;
  }
  const out: { node: CodeNode; distance: number }[] = [];
  for (const [other, distance] of seen) {
    const node = other === id ? undefined : source.node(other);
    if (node) out.push({ node, distance });
  }
  return out;
}

/**
 * Paths from `from` to `to`, shortest first, each as its edges in order;
 * at most `limit`, none longer than `maxDepth`. A path never visits a node
 * twice.
 */
export function paths(
  source: GraphSource,
  from: string,
  to: string,
  options: WalkOptions & { maxDepth?: number; limit?: number } = {},
): CodeEdge[][] {
  const maxDepth = options.maxDepth ?? 6;
  const limit = options.limit ?? 5;
  const found: CodeEdge[][] = [];
  // Breadth first, so shorter paths come first.
  let frontier: { at: string; path: CodeEdge[]; visited: Set<string> }[] = [
    { at: from, path: [], visited: new Set([from]) },
  ];
  for (let depth = 0; depth < maxDepth && frontier.length > 0; depth++) {
    const next: typeof frontier = [];
    for (const { at, path, visited } of frontier)
      for (const { edge, other } of steps(source, at, options)) {
        if (visited.has(other)) continue;
        const longer = [...path, edge];
        if (other === to) {
          found.push(longer);
          if (found.length >= limit) return found;
          continue;
        }
        next.push({
          at: other,
          path: longer,
          visited: new Set([...visited, other]),
        });
      }
    // A frontier that grows without bound on a hub stops the search.
    frontier = next.slice(0, 5000);
  }
  return found;
}

/** A node and what a trace reached from it. */
export interface TraceNode {
  node: CodeNode;
  /** The edge that reached it; none for the root. */
  via?: CodeEdge;
  children: TraceNode[];
  /** Already shown above in this trace: its children aren't repeated. */
  repeated?: true;
}

/**
 * A tree of what `id` reaches (`out`: what it calls, requests, runs) or
 * what reaches it (`in`: its callers), `depth` levels deep, each node once
 * with its children (later visits are marked `repeated`).
 */
export function trace(
  source: GraphSource,
  id: string,
  options: WalkOptions & { depth?: number; maxNodes?: number } = {},
): TraceNode | null {
  const root = source.node(id);
  if (!root) return null;
  const depth = options.depth ?? 2;
  const maxNodes = options.maxNodes ?? 60;
  const seen = new Set([id]);
  let count = 1;
  const grow = (tree: TraceNode, level: number) => {
    if (level >= depth) return;
    for (const { edge, other } of steps(source, tree.node.id, options)) {
      if (count >= maxNodes) return;
      const node = source.node(other);
      if (!node) continue;
      count++;
      if (seen.has(other)) {
        tree.children.push({ node, via: edge, children: [], repeated: true });
        continue;
      }
      seen.add(other);
      const child: TraceNode = { node, via: edge, children: [] };
      tree.children.push(child);
      grow(child, level + 1);
    }
  };
  const tree: TraceNode = { node: root, children: [] };
  grow(tree, 0);
  return tree;
}

export interface GraphFilter {
  repos?: readonly string[];
  /** Files under this path (`src/orders/`), or this file. */
  pathPrefix?: string;
  nodeKinds?: readonly NodeKind[];
  edgeKinds?: readonly EdgeKind[];
  methods?: readonly EdgeMethod[];
}

/**
 * The part of a graph a filter keeps: its nodes, and the edges between two
 * kept nodes. A diagram of a folder, of one repository's routes, of calls
 * found exactly.
 */
export function subgraph(graph: CodeGraph, filter: GraphFilter): CodeGraph {
  const nodes = graph.nodes.filter(
    (node) =>
      (!filter.repos ||
        (node.repo !== undefined && filter.repos.includes(node.repo))) &&
      (!filter.pathPrefix ||
        (node.path !== undefined && node.path.startsWith(filter.pathPrefix))) &&
      (!filter.nodeKinds || filter.nodeKinds.includes(node.kind)),
  );
  const kept = new Set(nodes.map((node) => node.id));
  const edges = graph.edges.filter(
    (edge) =>
      kept.has(edge.from) &&
      kept.has(edge.to) &&
      (!filter.edgeKinds || filter.edgeKinds.includes(edge.kind)) &&
      (!filter.methods || filter.methods.includes(edge.method)),
  );
  return { nodes, edges };
}

/** The nodes `trace` or `neighbours` reached around `id`, with the edges between them, as a graph. */
export function around(
  source: GraphSource,
  id: string,
  options: WalkOptions & { depth?: number } = {},
): CodeGraph {
  const root = source.node(id);
  if (!root) return { nodes: [], edges: [] };
  const nodes = [
    root,
    ...neighbours(source, id, options).map((one) => one.node),
  ];
  const ids = new Set(nodes.map((node) => node.id));
  const edges: CodeEdge[] = [];
  const seen = new Set<string>();
  for (const node of nodes)
    for (const edge of source.out(node.id)) {
      if (!ids.has(edge.to)) continue;
      if (options.kinds && !options.kinds.includes(edge.kind)) continue;
      const key = `${edge.from}\n${edge.to}\n${edge.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push(edge);
    }
  return { nodes, edges };
}
