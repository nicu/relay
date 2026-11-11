// The code index's queries (docs/plans/code-index.md › Tools), over code.db:
// search, a symbol with its callers and callees, a symbol's body, a trace,
// routes and a route's flow, and a graph for diagrams. They run where the
// index is open: the code index's reader process (for MCP and windows) and
// the Assistant's worker (read-only). `read` reads a blob's text from git.

import {
  refOf,
  traceRefOf,
  type Ambiguous,
  type CodeFlowResult,
  type CodeReadResult,
  type CodeRouteRef,
  type CodeSearchResult,
  type CodeSymbolResult,
  type CodeTraceResult,
  type LinkedRef,
} from '../../shared/code/api';
import {
  around,
  steps,
  subgraph,
  trace,
  type WalkOptions,
} from '../../shared/code/graph';
import {
  buildDiagram,
  isCallable,
  MAX_TOPIC_SEEDS,
  topicSeeds,
  type DiagramModel,
  type DiagramSource,
  type DiagramSpec,
  type FocusFile,
} from '../../shared/code/diagram';
import { normalizePath, verbOf } from '../../shared/code/routes';
import { topicWords } from '../../shared/code/words';
import type {
  CodeEdge,
  CodeGraph,
  CodeNode,
  EdgeKind,
} from '../../shared/code/types';
import type { QueryName } from '../../shared/data/queries';
import type { Queries } from '../data/queries';
import type { CodeIndexRepository } from '../db/code-index';

const SEARCH_HITS = 12;
const MAX_LINKED = 15;
const MAX_READ_LINES = 150;
/** Most nodes of a kind a diagram reads (a large repository's files). */
const DIAGRAM_NODES = 20_000;
const FORWARD: EdgeKind[] = [
  'handles',
  'calls',
  'implements',
  'requests',
  'runs',
];
const BACKWARD: EdgeKind[] = [
  'calls',
  'implements',
  'handles',
  'requests',
  'runs',
];

/** Reads a blob's text from the repository at `folder`. */
export type BlobReader = (
  folder: string,
  blob: string,
) => Promise<string | null>;

const edgeAt = (edge: CodeEdge) =>
  edge.at ? `${edge.at.file}:${edge.at.line}` : undefined;

export function createCodeQueries(
  repository: CodeIndexRepository,
  read: BlobReader,
) {
  const { graph } = repository;

  /**
   * The node `text` names: an id, a route (`GET /api/orders/:id`, or its
   * path), a command id, or a symbol's name or qualified name; several
   * when a name is ambiguous, none when nothing matches.
   */
  const find = (text: string): CodeNode[] => {
    const asked = text.trim().replace(/^`|`$/g, '');
    const exact = graph.node(asked);
    if (exact) return [exact];
    // `repo/path:line`: the innermost symbol there.
    const place = /^([^/\s]+)\/(.+):(\d+)$/.exec(asked);
    if (place) {
      const at = repository.symbolAt(place[1], place[2], Number(place[3]));
      if (at) return [at];
    }
    const routeMatch = /^([A-Za-z]+)\s+(\/\S*)$/.exec(asked);
    const routes = repository.nodesOfKind('route');
    if (routeMatch || asked.startsWith('/')) {
      const verb = routeMatch ? verbOf(routeMatch[1]) : null;
      const path = normalizePath(routeMatch ? routeMatch[2] : asked);
      const found = routes.filter(
        (route) =>
          route.label.endsWith(` ${path}`) &&
          (!verb ||
            route.label.startsWith(`${verb} `) ||
            route.label.startsWith('ANY ')),
      );
      if (found.length) return found;
    }
    const command = graph.node(`command:${asked}`);
    if (command) return [command];
    const named = repository.symbolsNamed(asked.replace(/\(\)$/, ''));
    const qualified = named.filter((node) => node.label === asked);
    if (qualified.length === 1) return qualified;
    if (named.length) return named;
    // Last: the best search hit for what was asked.
    return repository.search(asked, 5);
  };

  /** The one node `text` names, or an `Ambiguous` listing the candidates, or null. */
  const one = (text: string): CodeNode | Ambiguous | null => {
    const found = find(text);
    if (found.length === 0) return null;
    if (found.length === 1) return found[0];
    return { candidates: found.slice(0, 10).map(refOf) };
  };

  const linked = (id: string, options: WalkOptions): LinkedRef[] =>
    steps(graph, id, options)
      .slice(0, MAX_LINKED * 2)
      .flatMap(({ edge, other }) => {
        const node = graph.node(other);
        if (!node) return [];
        const at = edgeAt(edge);
        return [
          {
            ref: refOf(node),
            kind: edge.kind,
            method: edge.method,
            ...(at ? { at } : {}),
          },
        ];
      })
      .slice(0, MAX_LINKED);

  const isAmbiguous = (
    value: CodeNode | Ambiguous | null,
  ): value is Ambiguous => !!value && 'candidates' in value;

  return {
    codeSearch({
      query,
      repo,
    }: {
      query: string;
      repo?: string;
    }): CodeSearchResult {
      return { hits: repository.search(query, SEARCH_HITS, repo).map(refOf) };
    },

    codeSymbol({ id }: { id: string }): CodeSymbolResult | Ambiguous | null {
      const node = one(id);
      if (!node || isAmbiguous(node)) return node;
      return {
        symbol: refOf(node),
        members: steps(graph, node.id, { kinds: ['contains'] })
          .map(({ other }) => graph.node(other))
          .filter((member): member is CodeNode => !!member)
          .slice(0, 40)
          .map(refOf),
        callers: linked(node.id, { direction: 'in', kinds: ['calls'] }),
        callees: linked(node.id, {
          direction: 'out',
          kinds: ['calls', 'requests', 'runs'],
        }),
        implementations: linked(node.id, {
          direction: 'out',
          kinds: ['implements'],
        }),
        implements: linked(node.id, { direction: 'in', kinds: ['implements'] }),
        handles: linked(node.id, { direction: 'in', kinds: ['handles'] }),
      };
    },

    async codeRead({
      symbol,
    }: {
      symbol: string;
    }): Promise<CodeReadResult | Ambiguous | null> {
      const node = one(symbol);
      if (!node || isAmbiguous(node)) return node;
      // A route reads as its handler.
      const target =
        node.kind === 'route' || node.kind === 'command'
          ? (steps(graph, node.id, { kinds: ['handles'] })
              .map(({ other }) => graph.node(other))
              .find(Boolean) ?? node)
          : node;
      if (!target.repo || !target.path || !target.line) return null;
      const file = repository.fileBlob(target.repo, target.path);
      if (!file) return null;
      const text = await read(file.folder, file.blob);
      if (text === null) return null;
      const lines = text.split('\n');
      const startLine = target.line;
      const end = target.endLine ?? target.line;
      const endLine = Math.min(end, startLine + MAX_READ_LINES - 1);
      return {
        symbol: refOf(target),
        startLine,
        endLine,
        text: lines
          .slice(startLine - 1, endLine)
          .map((line, i) => `${startLine + i}  ${line}`)
          .join('\n'),
        ...(end > endLine ? { cut: end - endLine } : {}),
      };
    },

    codeTrace({
      from,
      direction = 'callees',
      depth = 2,
    }: {
      from: string;
      direction?: 'callees' | 'callers';
      depth?: number;
    }): CodeTraceResult | Ambiguous | null {
      const node = one(from);
      if (!node || isAmbiguous(node)) return node;
      const tree = trace(graph, node.id, {
        direction: direction === 'callers' ? 'in' : 'out',
        kinds: direction === 'callers' ? BACKWARD : FORWARD,
        depth: Math.max(1, Math.min(depth, 5)),
        maxNodes: 50,
      });
      return tree ? { direction, tree: traceRefOf(tree) } : null;
    },

    codeRoutes({ repo }: { repo?: string }): CodeRouteRef[] {
      return repository.nodesOfKind('route', repo).map((route) => {
        const handler = steps(graph, route.id, { kinds: ['handles'] })
          .map(({ other }) => graph.node(other))
          .find((node): node is CodeNode => !!node);
        return {
          route: refOf(route),
          handler: handler ? refOf(handler) : null,
          callers: linked(route.id, { direction: 'in', kinds: ['requests'] }),
        };
      });
    },

    codeFlow({ route }: { route: string }): CodeFlowResult | Ambiguous | null {
      const node = one(route);
      if (!node || isAmbiguous(node)) return node;
      const tree = trace(graph, node.id, {
        direction: 'out',
        kinds: FORWARD,
        // Route, handler, a service, an interface, its implementation, a
        // call to another repository's route, and on through that.
        depth: 10,
        maxNodes: 60,
      });
      if (!tree) return null;
      const io: CodeFlowResult['io'] = [];
      const collect = (at: typeof tree) => {
        for (const child of at.children) {
          if (
            child.via &&
            (child.via.kind === 'requests' || child.via.kind === 'runs')
          ) {
            const where = edgeAt(child.via);
            io.push({
              from: refOf(at.node),
              to: refOf(child.node),
              kind: child.via.kind,
              method: child.via.method,
              ...(where ? { at: where } : {}),
            });
          }
          collect(child);
        }
      };
      collect(tree);
      return { route: refOf(node), tree: traceRefOf(tree), io };
    },

    /**
     * A diagram (docs/plans/code-diagrams.md) of a spec over the index: a
     * sequence's root found as the other tools find names; an epic's files
     * given by the caller, who read them from product knowledge.
     */
    codeDiagram({
      spec,
      focus,
    }: {
      spec: DiagramSpec;
      focus?: FocusFile[];
    }): DiagramModel {
      const source: DiagramSource = {
        ...graph,
        nodesOfKind: (kind, repo) =>
          repository.nodesOfKind(kind, repo, DIAGRAM_NODES),
      };
      const outgoing = (node: CodeNode) =>
        graph
          .out(node.id)
          .filter((edge) => edge.kind === 'calls' || edge.kind === 'requests')
          .length;
      const seedsFor = (text: string) =>
        topicSeeds(
          topicWords(text),
          (query, limit) => repository.search(query, limit),
          MAX_TOPIC_SEEDS,
          outgoing,
        );
      const uniqueName = (name: string) =>
        repository.symbolsNamed(name).length === 1;
      if (spec.kind === 'topic')
        return buildDiagram(source, spec, {
          seeds: spec.root ? seedsFor(spec.root) : [],
          uniqueName,
        });
      if (spec.kind === 'sequence' && spec.root) {
        // A route or a function that calls something starts a sequence;
        // words that name neither (a type, "3ds") draw the code about them.
        const asked = spec.root.trim().replace(/\(\)$/, '');
        const names = (node: CodeNode) =>
          node.id === asked ||
          node.label === asked ||
          node.label.split('.').pop() === asked;
        const found = find(spec.root);
        const root =
          found.find((node) => node.kind === 'route') ??
          found.find(
            (node) => names(node) && isCallable(node) && outgoing(node) > 0,
          );
        const seeds = root ? [] : seedsFor(spec.root);
        // Nothing named like it either: the sequence says so itself.
        if (!root && !seeds.length) return buildDiagram(source, spec, {});
        if (!root)
          return buildDiagram(
            source,
            { ...spec, kind: 'topic', depth: undefined },
            {
              seeds,
              uniqueName,
              note: `“${spec.root}” isn’t a route or a function that calls anything, so this is the code about it.`,
            },
          );
        return buildDiagram(source, spec, { root });
      }
      return buildDiagram(source, spec, focus ? { focus } : {});
    },

    /**
     * A graph for a diagram: around a node (`around`, `depth` steps either
     * way), else filtered (a repository, a folder); at most 2,000 nodes.
     */
    codeGraph({
      repo,
      pathPrefix,
      around: center,
      depth = 1,
    }: {
      repo?: string;
      pathPrefix?: string;
      around?: string;
      depth?: number;
    }): CodeGraph {
      if (center) {
        const node = find(center)[0];
        if (!node) return { nodes: [], edges: [] };
        return around(graph, node.id, {
          direction: 'both',
          depth: Math.min(depth, 3),
        });
      }
      const all = repository.allGraph();
      const filtered = subgraph(all, {
        ...(repo ? { repos: [repo] } : {}),
        ...(pathPrefix ? { pathPrefix } : {}),
      });
      const nodes = filtered.nodes.slice(0, 2000);
      const kept = new Set(nodes.map((node) => node.id));
      return {
        nodes,
        edges: filtered.edges.filter(
          (edge) => kept.has(edge.from) && kept.has(edge.to),
        ),
      };
    },
  };
}

export type CodeQueries = ReturnType<typeof createCodeQueries>;
export type CodeQueryName = keyof CodeQueries;
export const CODE_QUERIES: readonly CodeQueryName[] = [
  'codeSearch',
  'codeSymbol',
  'codeRead',
  'codeTrace',
  'codeRoutes',
  'codeFlow',
  'codeGraph',
];

/**
 * The registry's code queries (`codeSearch`…), as the query registry names
 * them; `codeDiagram` reads product knowledge too (diagram-queries.ts).
 */
export type RegistryCodeQueries = Pick<
  Queries,
  Exclude<Extract<QueryName, `code${string}`>, 'codeDiagram'>
>;

/**
 * The code index's queries for the registry: each asked of where the index
 * is open (the code index's reader process; the queries themselves in a
 * test), answered later as a snapshot.
 */
export function workerCodeQueries(
  ask: (query: CodeQueryName, params: unknown) => Promise<unknown>,
): RegistryCodeQueries {
  return Object.fromEntries(
    CODE_QUERIES.map((query) => [
      query,
      async (params: unknown) => ({
        data: await ask(query, params),
        syncedAt: null,
      }),
    ]),
  ) as unknown as RegistryCodeQueries;
}
