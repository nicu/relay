// The code index (docs/plans/code-index.md): definitions, calls, routes,
// outbound HTTP calls, DI and commands parsed from the linked repositories
// at HEAD, each edge saying how it was found. Read-only, the same queries
// the Assistant's code_* tools answer from.

import { z } from 'zod';
import {
  DIAGRAM_KINDS,
  DIAGRAM_OVERLAYS,
  type DiagramSpec,
} from '../../../shared/code/diagram';
import {
  applyChoice,
  MAX_CHOICE_GROUPS,
} from '../../../shared/code/diagram-choice';
import { toMermaid } from '../../../shared/code/diagram-mermaid';
import type { McpToolDef } from '../types';
import { compact } from './knowledge';
import { ok, read, tool, type McpToolDeps } from './shared';

const target = z
  .string()
  .min(1)
  .describe(
    'A node id from another code_ tool (`shop/src/a.ts#Orders.find`, `route:shop:GET /api/x`), a symbol name (`computeTotal`, `OrdersService.find`), a place (`shop/src/a.ts:12`), a route (`GET /api/orders/:id`) or a command id.',
  );
const repo = z
  .string()
  .optional()
  .describe('A linked repository, by name; all when left out.');

/** A diagram's view spec (docs/plans/code-diagrams.md), as MCP clients write it. */
export const diagramSpecSchema = z.object({
  kind: z
    .enum(DIAGRAM_KINDS)
    .describe(
      '`modules`: folders as layers and the imports between them; `routes`: every route with its handler and request/response types; `sequence`: what a route does, step by step, across classes and services; `services`: the linked repositories and the HTTP calls between them; `epic`: the files an epic’s commits changed and what they import; `topic`: how something works, for words naming it (`3ds`, `invoice total`): the functions and methods named like them, the calls between them and one step beyond, by file.',
    ),
  root: z
    .string()
    .optional()
    .describe(
      '`modules`: a repository or folder (`shop/src/orders`); `routes`: a repository; `sequence`: a route (`GET /api/orders/:id`) or a function; `epic`: its key; `topic`: the words.',
    ),
  depth: z
    .number()
    .int()
    .min(0)
    .max(8)
    .optional()
    .describe(
      '`modules`: folder levels (default 2); `sequence`: calls followed (default 4); `epic`: import steps around the changed files (default 1); `topic`: call steps beyond the code named (0-2, default 1).',
    ),
  edges: z
    .array(z.enum(['imports', 'calls', 'requests', 'runs', 'implements']))
    .optional()
    .describe('`modules` and `epic`: what joins two parts (default imports).'),
  methods: z
    .array(z.enum(['exact', 'resolved', 'name-match']))
    .optional()
    .describe(
      'Only edges found these ways; leave out `name-match` for only sure ones.',
    ),
  repos: z.array(z.string()).optional(),
  exclude: z
    .array(z.string())
    .optional()
    .describe('`repo/path` prefixes left out, e.g. tests.'),
  overlays: z
    .array(z.enum(DIAGRAM_OVERLAYS))
    .optional()
    .describe(
      'Product knowledge on each file or folder: issues that changed it, recent commits.',
    ),
});

export function codeTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'code_search',
      mode: 'read',
      description:
        'Finds functions, classes, methods and types in the linked repositories by words of their names (split on camelCase), signatures and doc comments, best first, each with its file:line and id.',
      input: {
        query: z.string().min(1).max(200).describe('Words or a name.'),
        repo,
      },
      run: async ({ query, repo: name }) => {
        const { data } = await read(deps, 'codeSearch', {
          query,
          ...(name && { repo: name }),
        });
        return ok(compact(data));
      },
    }),
    tool({
      name: 'code_symbol',
      mode: 'read',
      description:
        'A symbol with its signature, doc and place, its members, callers and callees one step away, implementations (interface → class, through bases and DI registrations) and the routes or commands it handles. Each edge has `method`: exact, resolved (through an import, a declared type, DI, a route path) or name-match. A name several symbols share returns `candidates` to pick from.',
      input: { id: target },
      run: async ({ id }) => {
        const { data } = await read(deps, 'codeSymbol', { id });
        if (!data)
          throw new Error(
            `Nothing in the code index is named ${id}. code_search finds it by words.`,
          );
        return ok(compact(data));
      },
    }),
    tool({
      name: 'code_read',
      mode: 'read',
      description:
        "Just one symbol's source lines (a route's or command's handler), numbered, as indexed at HEAD.",
      input: { symbol: target },
      run: async ({ symbol }) => {
        const { data } = await read(deps, 'codeRead', { symbol });
        if (!data) throw new Error(`No source for ${symbol}.`);
        return ok(compact(data));
      },
    }),
    tool({
      name: 'code_trace',
      mode: 'read',
      description:
        'A tree of what a symbol reaches (`callees`: calls, implementations, HTTP calls, commands) or what reaches it (`callers`, up to routes), `depth` levels (1-5, default 2).',
      input: {
        from: target,
        direction: z.enum(['callees', 'callers']).optional(),
        depth: z.number().int().min(1).max(5).optional(),
      },
      run: async ({ from, direction, depth }) => {
        const { data } = await read(deps, 'codeTrace', {
          from,
          ...(direction && { direction }),
          ...(depth && { depth }),
        });
        if (!data)
          throw new Error(`Nothing in the code index is named ${from}.`);
        return ok(compact(data));
      },
    }),
    tool({
      name: 'code_routes',
      mode: 'read',
      description:
        'HTTP routes in the linked repositories (Express/Fastify, Nest, ASP.NET controllers and minimal APIs, Next.js files): verb and path, handler, and the calls reaching each from any repository, matched by literal path.',
      input: { repo },
      run: async ({ repo: name }) => {
        const { data } = await read(
          deps,
          'codeRoutes',
          name ? { repo: name } : {},
        );
        return ok({ routes: compact(data) });
      },
    }),
    tool({
      name: 'code_flow',
      mode: 'read',
      description:
        "A route's flow: its handler, the calls it makes with interfaces resolved to their registered implementations, on into other repositories' routes, and `io`: where it leaves the code (HTTP calls, commands).",
      input: {
        route: z.string().min(1).describe('`GET /api/orders/:id`, or a path.'),
      },
      run: async ({ route }) => {
        const { data } = await read(deps, 'codeFlow', { route });
        if (!data)
          throw new Error(`No route ${route}. code_routes lists them.`);
        return ok(compact(data));
      },
    }),
    tool({
      name: 'code_diagram',
      mode: 'read',
      description:
        "A diagram of the code as Mermaid (paste it into Jira, Confluence or GitHub): a module map, a route catalogue, a route's sequence, the services and their HTTP calls, an epic's changed files, or the code about a topic (\"how does 3DS work\": kind topic, root 3ds). Every node and edge comes from the code index. To narrow it, call again with `keep` (node ids from `nodes`) and `groups` to name sets of them; ids it doesn't have are ignored, and nothing is ever added.",
      input: {
        spec: diagramSpecSchema,
        keep: z
          .array(z.string())
          .max(200)
          .optional()
          .describe("Ids of the diagram's nodes to keep."),
        groups: z
          .array(
            z.object({
              name: z.string().min(1).max(40),
              ids: z.array(z.string()).min(1),
            }),
          )
          .max(MAX_CHOICE_GROUPS)
          .optional()
          .describe('Named groups of node ids to draw them in.'),
      },
      run: async ({ spec, keep, groups }) => {
        const { data } = await read(deps, 'codeDiagram', {
          spec: spec as DiagramSpec,
        });
        const { model, ignored } = applyChoice(data, {
          ...(keep ? { keep } : {}),
          ...(groups ? { groups } : {}),
        });
        return ok({
          title: model.title,
          mermaid: toMermaid(model),
          nodes: model.nodes.map((node) => ({
            id: node.id,
            label: node.label,
          })),
          ...(model.notes.length ? { notes: model.notes } : {}),
          ...(ignored.length ? { ignored } : {}),
        });
      },
    }),
  ];
}
