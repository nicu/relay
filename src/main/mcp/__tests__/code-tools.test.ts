// @vitest-environment node
// The code_* tools over the fixture's repositories, indexed for real, through
// the registry's code queries as the code index's reader answers them.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  CodeRouteRef,
  CodeSearchResult,
  CodeTraceResult,
} from '../../../shared/code/api';
import {
  BILLING,
  SHOP_API,
  SHOP_WEB,
  writeRepo,
} from '../../../test/code/fixture';
import { testDatabase } from '../../../test/db';
import { runCodeIndex } from '../../code/indexer';
import { createDiagramQueries } from '../../code/diagram-queries';
import { createCodeQueries, workerCodeQueries } from '../../code/queries';
import { readBlobText } from '../../code/read';
import type { Mutations } from '../../data/mutations';
import type { Queries } from '../../data/queries';
import { createCodeIndexRepository, openCodeIndex } from '../../db/code-index';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { createMcpToolset } from '../tools';
import { data, NOW, READER } from './harness';

let dir: string;
let call: (
  name: string,
  args?: Record<string, unknown>,
) => ReturnType<
  ReturnType<ReturnType<typeof createMcpToolset>['tools']>[number]['run']
>;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-code-mcp-'));
  const repository = createCodeIndexRepository(openCodeIndex(':memory:'));
  await runCodeIndex({
    repository,
    repos: [
      {
        name: 'shop-api',
        path: writeRepo(path.join(dir, 'shop-api'), SHOP_API),
      },
      {
        name: 'shop-web',
        path: writeRepo(path.join(dir, 'shop-web'), SHOP_WEB),
      },
      { name: 'billing', path: writeRepo(path.join(dir, 'billing'), BILLING) },
    ],
    now: () => NOW,
  });
  const queries = createCodeQueries(repository, readBlobText);
  const ask = async (query: keyof typeof queries, params: unknown) =>
    (queries[query] as (p: unknown) => unknown)(params);
  const toolset = createMcpToolset({
    queries: {
      ...workerCodeQueries(ask),
      // Product knowledge says EPIC-1's commits changed the SQL repository.
      ...createDiagramQueries({
        ask,
        knowledge: {
          knowledgeIssueCode: async () => ({
            data: {
              files: [
                {
                  repo: 'shop-api',
                  path: 'src/orders/sql-repo.ts',
                  commits: 2,
                  lastAt: NOW,
                  current: true,
                  issues: 1,
                },
              ],
            } as never,
            syncedAt: null,
          }),
          knowledgeCodeIssues: async ({ path: at }) => ({
            data: { repo: null, path: at, commits: [], issues: [] },
            syncedAt: null,
          }),
        },
        now: () => NOW,
      }),
    } as unknown as Queries,
    mutations: {} as Mutations,
    commands: { run: async () => undefined } as never,
    stores: {
      get: () => ({ mcpMode: 'read', mcpAskBeforeWrite: false }),
    } as never,
    sync: {
      read: async () => undefined,
      refresh: async () => undefined,
      status: () => [],
      changed: () => undefined,
    } as never,
    requests: createMcpRequestRepository(testDatabase(), { now: () => NOW }),
    now: () => NOW,
    newId: () => 'request-1',
  });
  call = (name, args = {}) =>
    toolset
      .tools()
      .find((tool) => tool.name === name)!
      .run(args, READER);
}, 60_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the code tools', () => {
  it('find a symbol, then its callers with how each was found', async () => {
    const { hits } = data(
      await call('code_search', { query: 'computeTotal' }),
    ) as unknown as CodeSearchResult;
    expect(hits[0].id).toBe('shop-api/src/pricing/total.ts#computeTotal');
    const symbol = data(await call('code_symbol', { id: hits[0].id }));
    expect(symbol.callers).toEqual([
      expect.objectContaining({
        ref: expect.objectContaining({ label: 'createOrder' }),
        method: 'resolved',
      }),
    ]);
    // Compact: empty lists left out.
    expect('implementations' in symbol).toBe(false);
  });

  it('list routes and follow one across repositories', async () => {
    const { routes } = data(
      await call('code_routes', { repo: 'billing' }),
    ) as unknown as {
      routes: CodeRouteRef[];
    };
    expect(routes.map((one) => one.route.label)).toEqual([
      'GET /api/Invoices/:param',
      'GET /health',
    ]);
    const flow = data(await call('code_flow', { route: 'GET /orders/:id' }));
    expect(flow.io).toEqual([
      expect.objectContaining({
        kind: 'requests',
        to: expect.objectContaining({ label: 'GET /api/Invoices/:param' }),
      }),
    ]);
  });

  it('read one body, trace, and say what they don’t know', async () => {
    const body = data(
      await call('code_read', { symbol: 'InvoiceService.Load' }),
    );
    expect(body.text).toBe(
      '16      private Invoice Load(string id) => new Invoice(id);',
    );
    const trace = data(
      await call('code_trace', { from: 'loadOrder', direction: 'callees' }),
    ) as unknown as CodeTraceResult;
    expect(trace.tree.children[0].ref.label).toBe('GET /orders/:param');
    expect(await call('code_symbol', { id: 'noSuchThing' })).toMatchObject({
      ok: false,
      error: expect.stringContaining('code_search'),
    });
  });

  it('draw a diagram as Mermaid, and narrow it only to nodes it has', async () => {
    const services = data(
      await call('code_diagram', { spec: { kind: 'services' } }),
    ) as unknown as { mermaid: string; nodes: { id: string }[] };
    expect(services.nodes.map((node) => node.id)).toEqual([
      'service:billing',
      'service:shop-api',
      'service:shop-web',
    ]);
    expect(services.mermaid).toContain('flowchart LR');
    expect(services.mermaid).toContain('GET /api/Invoices/:param');
    const narrowed = data(
      await call('code_diagram', {
        spec: { kind: 'services' },
        keep: ['service:shop-api', 'service:billing', 'service:made-up'],
        groups: [
          { name: 'Backend', ids: ['service:shop-api', 'service:billing'] },
        ],
      }),
    ) as unknown as { mermaid: string; nodes: unknown[]; ignored: string[] };
    expect(narrowed.nodes).toHaveLength(2);
    expect(narrowed.ignored).toEqual(['service:made-up']);
    expect(narrowed.mermaid).toContain('subgraph g1["Backend"]');
  });

  it('draw a route’s sequence through DI into another service', async () => {
    const sequence = data(
      await call('code_diagram', {
        spec: { kind: 'sequence', root: 'GET /orders/:id' },
      }),
    ) as unknown as { mermaid: string };
    expect(
      sequence.mermaid
        .split('\n')
        .filter((line) => line.includes('->>') || line.includes('-)')),
    ).toEqual([
      '  p1-)p2: GET /orders/:param',
      '  p2->>p3: find()',
      '  p3->>p4: find() via OrdersRepo.find',
      '  p4-)p5: GET /api/Invoices/:param',
      // And on in billing, its interface resolved by AddScoped.
      '  p5->>p6: Find() via IInvoiceService.Find',
    ]);
  });

  it('draw an epic’s changed files from product knowledge, and what they import', async () => {
    const epic = data(
      await call('code_diagram', { spec: { kind: 'epic', root: 'EPIC-1' } }),
    ) as unknown as { nodes: { id: string }[]; mermaid: string };
    expect(epic.nodes.map((node) => node.id)).toEqual([
      'shop-api/src/app.module.ts',
      'shop-api/src/orders/orders.service.ts',
      'shop-api/src/orders/sql-repo.ts',
    ]);
    expect(epic.mermaid).toContain('class n3 focus');
  });
});
