// The Assistant's code index tools (docs/plans/code-index.md › Tools):
// code_search, code_symbol, code_read, code_trace, code_routes, code_flow,
// over code.db opened read-only in the Assistant's worker. Answers are
// short lines with `repo/path:line` and ids (shared/code/answers.ts), so
// the Built-in model reads them as well as Claude: each takes one or two
// plain strings, and a name several symbols share asks for an id instead
// of guessing.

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
  };
}
