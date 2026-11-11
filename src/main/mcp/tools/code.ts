// The code index (docs/plans/code-index.md): definitions, calls, routes,
// outbound HTTP calls, DI and commands parsed from the linked repositories
// at HEAD, each edge saying how it was found. Read-only, the same queries
// the Assistant's code_* tools answer from.

import { z } from 'zod';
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
  ];
}
