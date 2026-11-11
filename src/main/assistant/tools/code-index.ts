// The Assistant's code index tools (docs/plans/code-index.md › Tools):
// code_search, code_symbol, code_read, code_trace, code_routes, code_flow,
// over code.db opened read-only in the Assistant's worker. Answers are
// short lines with `repo/path:line` and ids (shared/code/answers.ts), so
// the Built-in model reads them as well as Claude: each takes one or two
// plain strings, and a name several symbols share asks for an id instead
// of guessing. code_diagram draws Mermaid (docs/plans/code-diagrams.md);
// the model may only narrow it to the ids it lists and name groups of
// them, which `applyChoice` checks: it never adds a node or an edge.

import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import {
  flowText,
  readText,
  routesText,
  searchText,
  symbolText,
  traceText,
} from '../../../shared/code/answers';
import { diagramTitle } from '../../../shared/code/diagram';
import {
  applyChoice,
  diagramOutline,
  MAX_CHOICE_GROUPS,
} from '../../../shared/code/diagram-choice';
import { toMermaid } from '../../../shared/code/diagram-mermaid';
import { readBlobText } from '../../code/read';
import { createCodeQueries, type CodeQueries } from '../../code/queries';
import {
  createCodeIndexRepository,
  openCodeIndexReadOnly,
} from '../../db/code-index';

/** The environment variable main hands the worker the index's file in. */
export const CODE_INDEX_ENV = 'RELAY_CODE_INDEX';

/** The tools' names, for turns that read code. */
export const CODE_INDEX_TOOLS = [
  'code_search',
  'code_symbol',
  'code_read',
  'code_trace',
  'code_routes',
  'code_flow',
  'code_diagram',
] as const;

const NOT_BUILT =
  'The code index isn’t built yet. Use search and outline instead.';

/** Runs a tool body against the queries; an error comes back as text. */
function answering(
  queries: () => CodeQueries | null,
  body: (queries: CodeQueries) => string | Promise<string>,
) {
  return async () => {
    const open = queries();
    if (!open) return NOT_BUILT;
    try {
      return await body(open);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
}

/** The code index's tools over `file` (code.db); none when there is no index to read. */
export function createCodeIndexTools(file: string | undefined): ToolSet {
  // No index yet (never run, or no repository linked): no tools, rather
  // than six a small model would call for nothing.
  const db = file ? openCodeIndexReadOnly(file) : null;
  if (!db) return {};
  const opened = createCodeQueries(createCodeIndexRepository(db), readBlobText);
  const queries = () => opened;
  const target = z
    .string()
    .describe(
      'An id from another code_ tool (best), a name (`computeTotal`, `OrdersService.find`), or a place (`repo/path:line`).',
    );
  return {
    code_search: tool({
      description:
        'Find functions, classes, methods and types by words (names are split: "order total" finds computeOrderTotal), their signatures and doc comments. Returns each with its file:line and id. Use it first to find where something is defined.',
      inputSchema: z.object({
        query: z.string().describe('Words, e.g. "invoice total" or a name.'),
        repo: z.string().optional().describe('Only this repository, by name.'),
      }),
      execute: ({ query, repo }) =>
        answering(queries, (q) =>
          searchText(query, q.codeSearch({ query, ...(repo ? { repo } : {}) })),
        )(),
    }),
    code_symbol: tool({
      description:
        'One symbol: its signature, doc, file:line, members, who calls it and what it calls (one step), implementations and routes it handles. Each edge says if it was found only by name.',
      inputSchema: z.object({ id: target }),
      execute: ({ id }) =>
        answering(queries, (q) => symbolText(id, q.codeSymbol({ id })))(),
    }),
    code_read: tool({
      description:
        'The source of just one symbol (a function, method or class), with line numbers. Cheaper than read_file.',
      inputSchema: z.object({ symbol: target }),
      execute: ({ symbol }) =>
        answering(queries, async (q) =>
          readText(symbol, await q.codeRead({ symbol })),
        )(),
    }),
    code_trace: tool({
      description:
        'Follow calls from a symbol as a tree: "callees" (what it calls, on through interfaces to implementations, HTTP calls and commands) or "callers" (what reaches it, up to routes). depth 1-4, default 2.',
      inputSchema: z.object({
        from: target,
        direction: z.enum(['callees', 'callers']).optional(),
        depth: z.number().int().min(1).max(4).optional(),
      }),
      execute: ({ from, direction, depth }) =>
        answering(queries, (q) =>
          traceText(
            from,
            q.codeTrace({
              from,
              ...(direction ? { direction } : {}),
              ...(depth ? { depth } : {}),
            }),
          ),
        )(),
    }),
    code_routes: tool({
      description:
        'The HTTP routes in the linked repositories (Express, Fastify, Nest, ASP.NET, Next.js): verb and path, the handler with file:line, and calls to it from any repository.',
      inputSchema: z.object({
        repo: z.string().optional().describe('Only this repository, by name.'),
      }),
      execute: ({ repo }) =>
        answering(queries, (q) =>
          routesText(q.codeRoutes(repo ? { repo } : {})),
        )(),
    }),
    code_flow: tool({
      description:
        'What happens when a route is called: its handler, the calls it makes (interfaces resolved to their registered implementations), and where it leaves the code (HTTP calls to other services, commands). Give the route as "GET /api/orders/:id" or its path.',
      inputSchema: z.object({
        route: z.string().describe('A route, e.g. "GET /api/orders/:id".'),
      }),
      execute: ({ route }) =>
        answering(queries, (q) => flowText(route, q.codeFlow({ route })))(),
    }),
    code_diagram: tool({
      description:
        'Draw the code as a Mermaid diagram. For how something works ("diagram of the 3DS handling"), use kind topic with root the words that name it ("3ds"): the functions named like them and the calls between them. Other kinds: modules (folders and their imports; root a repo or folder), routes (each route, its handler and types), sequence (what one route or function does, step by step; root a route like "GET /api/orders/:id" or a function name from code_search), services (repos and their HTTP calls). The answer lists node ids; to narrow it, call again with keep (some of those ids) and groups (a name and ids each). Unknown ids are ignored. Give the user the diagram as it comes back, with a sentence on what it shows.',
      inputSchema: z.object({
        kind: z.enum(['topic', 'sequence', 'modules', 'routes', 'services']),
        root: z
          .string()
          .optional()
          .describe(
            'topic: words naming it ("3ds", "invoice total"); sequence: a route or a function; modules: a repo or folder.',
          ),
        depth: z.number().int().min(0).max(6).optional(),
        keep: z
          .array(z.string())
          .max(80)
          .optional()
          .describe('Node ids to keep, from an earlier answer.'),
        groups: z
          .array(
            z.object({
              name: z.string().describe('A short name, e.g. "Payments".'),
              ids: z.array(z.string()),
            }),
          )
          .max(MAX_CHOICE_GROUPS)
          .optional(),
      }),
      execute: ({ kind, root, depth, keep, groups }) =>
        answering(queries, (q) => {
          const spec = {
            kind,
            ...(root ? { root } : {}),
            ...(depth ? { depth } : {}),
          };
          const built = q.codeDiagram({ spec });
          if (!built.nodes.length)
            return (
              built.notes[0] ?? `Nothing to draw for ${diagramTitle(spec)}.`
            );
          // One box and no arrows isn't a diagram: say so, so the model
          // tries other words instead of showing it.
          if (built.nodes.length < 2 || !built.edges.length)
            return [
              `${diagramTitle(spec)} found ${built.nodes.length === 1 ? 'one thing' : `${built.nodes.length} things`} and no calls between them, too little to draw:`,
              diagramOutline(built),
              ...built.notes,
              'Try kind topic with other words, or code_search for the function that does it and kind sequence on it.',
            ].join('\n');
          const { model, ignored } = applyChoice(built, {
            ...(keep ? { keep } : {}),
            ...(groups ? { groups } : {}),
          });
          const narrowed = !!keep?.length || !!groups?.length;
          return [
            '```mermaid',
            toMermaid(model),
            '```',
            ...model.notes,
            ...(ignored.length
              ? [`Not in the diagram, ignored: ${ignored.join(', ')}`]
              : []),
            ...(narrowed ? [] : ['Nodes:', diagramOutline(model)]),
          ].join('\n');
        })(),
    }),
  };
}
