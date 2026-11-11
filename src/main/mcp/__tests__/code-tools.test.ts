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
  const toolset = createMcpToolset({
    queries: workerCodeQueries(async (query, params) =>
      (queries[query] as (p: unknown) => unknown)(params),
    ) as unknown as Queries,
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
});
