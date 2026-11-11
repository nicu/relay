// @vitest-environment node
// The code index end to end, nothing faked: three real repositories (the
// fixture) read by git, parsed with tree-sitter, linked, written to code.db
// and answered by the queries the Assistant and MCP use.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  flowText,
  readText,
  routesText,
  searchText,
  symbolText,
  traceText,
} from '../../../shared/code/answers';
import type {
  CodeFlowResult,
  CodeSymbolResult,
} from '../../../shared/code/api';
import {
  BILLING,
  SHOP_API,
  SHOP_WEB,
  writeRepo,
} from '../../../test/code/fixture';
import { createCodeIndexRepository, openCodeIndex } from '../../db/code-index';
import { runCodeIndex } from '../indexer';
import { createCodeQueries } from '../queries';
import { readBlobText } from '../read';

let dir: string;
let repos: { name: string; path: string }[];
let repository: ReturnType<typeof createCodeIndexRepository>;
let queries: ReturnType<typeof createCodeQueries>;
let now = 1_000;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-code-'));
  repos = [
    { name: 'shop-api', path: writeRepo(path.join(dir, 'shop-api'), SHOP_API) },
    { name: 'shop-web', path: writeRepo(path.join(dir, 'shop-web'), SHOP_WEB) },
    { name: 'billing', path: writeRepo(path.join(dir, 'billing'), BILLING) },
  ];
  repository = createCodeIndexRepository(openCodeIndex(':memory:'));
  const { rebuilt, errors } = await runCodeIndex({
    repository,
    repos,
    now: () => now++,
  });
  expect(errors).toEqual([]);
  expect(rebuilt).toBe(true);
  queries = createCodeQueries(repository, readBlobText);
}, 60_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the code index over three repositories', () => {
  it('indexes code at HEAD, without build output', () => {
    const run = repository.lastRun()!;
    expect(run.files).toBe(13);
    expect(repository.fileBlob('shop-api', 'dist/server.js')).toBeNull();
  });

  it('finds symbols by words of their names, signatures and docs', () => {
    const hits = queries.codeSearch({ query: 'compute total' }).hits;
    expect(hits[0]).toMatchObject({
      id: 'shop-api/src/pricing/total.ts#computeTotal',
      at: 'shop-api/src/pricing/total.ts:2',
      signature: 'export function computeTotal(lines: Line[]): number',
    });
    expect(
      queries.codeSearch({ query: 'invoice' }).hits.map((hit) => hit.label),
    ).toEqual(
      expect.arrayContaining(['InvoiceService.Find', 'InvoicesController']),
    );
    expect(
      searchText(
        'compute total',
        queries.codeSearch({ query: 'compute total' }),
      ),
    ).toContain(
      '- export function computeTotal(lines: Line[]): number — shop-api/src/pricing/total.ts:2 [id: shop-api/src/pricing/total.ts#computeTotal]',
    );
  });

  it('resolves calls through imports and re-exports', () => {
    const symbol = queries.codeSymbol({
      id: 'computeTotal',
    }) as CodeSymbolResult;
    expect(
      symbol.callers.map((one) => [one.ref.label, one.method, one.at]),
    ).toEqual([['createOrder', 'resolved', 'shop-api/src/orders/create.ts:5']]);
    expect(symbol.symbol.doc).toBe(
      "The order's total: each line's price times its quantity.",
    );
  });

  it('resolves members by their declared types, and implementations by DI', () => {
    const service = queries.codeSymbol({
      id: 'OrdersService.find',
    }) as CodeSymbolResult;
    expect(service.callees.map((one) => [one.ref.label, one.method])).toEqual([
      ['OrdersRepo.find', 'resolved'],
    ]);
    const repo = queries.codeSymbol({
      id: 'OrdersRepo.find',
    }) as CodeSymbolResult;
    expect(repo.implementations.map((one) => one.ref.id)).toEqual([
      'shop-api/src/orders/sql-repo.ts#SqlOrdersRepo.find',
    ]);
    // C#: a field's interface, and AddScoped's implementation.
    const action = queries.codeSymbol({
      id: 'InvoicesController.Get',
    }) as CodeSymbolResult;
    expect(action.callees.map((one) => [one.ref.label, one.method])).toEqual([
      ['IInvoiceService.Find', 'resolved'],
    ]);
    const find = queries.codeSymbol({
      id: 'IInvoiceService.Find',
    }) as CodeSymbolResult;
    expect(find.implementations.map((one) => one.ref.label)).toEqual([
      'InvoiceService.Find',
    ]);
    const impl = queries.codeSymbol({
      id: 'InvoiceService.Find',
    }) as CodeSymbolResult;
    expect(impl.callees.map((one) => [one.ref.label, one.method])).toEqual([
      ['InvoiceService.Load', 'exact'],
    ]);
  });

  it('lists routes of every framework, with their handlers and callers in other repositories', () => {
    const routes = queries.codeRoutes({});
    const byLabel = Object.fromEntries(
      routes.map((one) => [one.route.label, one]),
    );
    expect(Object.keys(byLabel).sort()).toEqual([
      'GET /api/Invoices/:param',
      'GET /api/health',
      'GET /health',
      'GET /orders/:param',
      'POST /api/orders',
    ]);
    expect(byLabel['GET /orders/:param'].handler?.label).toBe(
      'OrdersController.find',
    );
    expect(
      byLabel['GET /orders/:param'].callers.map((one) => one.ref.label),
    ).toEqual(['loadOrder']);
    expect(byLabel['POST /api/orders'].handler?.label).toBe('createOrder');
    expect(
      byLabel['POST /api/orders'].callers.map((one) => [
        one.ref.label,
        one.method,
      ]),
    ).toEqual([['placeOrder', 'resolved']]);
    expect(byLabel['GET /api/Invoices/:param'].handler?.label).toBe(
      'InvoicesController.Get',
    );
    expect(
      byLabel['GET /api/Invoices/:param'].callers.map((one) => one.ref.label),
    ).toEqual(['SqlOrdersRepo.find']);
    // An inline handler is a symbol of its own.
    expect(byLabel['GET /api/health'].handler?.label).toBe('GET /api/health');
    expect(routesText(routes)).toContain(
      '- GET /orders/:param — OrdersController.find shop-api/src/orders/orders.controller.ts:9 · called from shop-web/src/api.ts:3',
    );
  });

  it('follows a route through its handler, the service, DI, and into another repository', () => {
    const flow = queries.codeFlow({
      route: 'GET /orders/:id',
    }) as CodeFlowResult;
    const text = flowText('GET /orders/:id', flow);
    expect(text).toContain("handles → find(@Param('id') id: string)");
    expect(text).toContain('implements → async find(id: string)');
    expect(
      flow.io.map((one) => [one.kind, one.to.label, one.from.label]),
    ).toEqual([['requests', 'GET /api/Invoices/:param', 'SqlOrdersRepo.find']]);
    // On into billing: its handler, the interface, the registered implementation.
    expect(text).toContain(
      'public Invoice Find(string id) — billing/Services/InvoiceService.cs:11',
    );
  });

  it('traces callers and callees, and reads one symbol’s body', async () => {
    const callers = queries.codeTrace({
      from: 'computeTotal',
      direction: 'callers',
      depth: 3,
    });
    const text = traceText('computeTotal', callers);
    expect(text).toContain(
      'calls → export function createOrder(req: Request, res: Response)',
    );
    expect(text).toContain('handles → POST /api/orders');
    expect(text).toContain('requests → export const placeOrder');

    const body = readText(
      'createOrder',
      await queries.codeRead({ symbol: 'createOrder' }),
    );
    expect(body).toBe(
      [
        'export function createOrder(req: Request, res: Response) — shop-api/src/orders/create.ts:4 (lines 4-7)',
        '4  export function createOrder(req: Request, res: Response) {',
        '5    const total = computeTotal(req.body.lines);',
        '6    res.json({ total });',
        '7  }',
      ].join('\n'),
    );
  });

  it('links commands run to the command, and asks which when a name is ambiguous', () => {
    const page = queries.codeSymbol({ id: 'OrderPage' }) as CodeSymbolResult;
    expect(page.callees.map((one) => one.ref.label)).toEqual(
      expect.arrayContaining(['loadOrder', 'placeOrder', 'order.placed']),
    );
    const find = queries.codeSymbol({ id: 'find' });
    expect(symbolText('find', find)).toMatch(
      /^"find" matches \d+; call again with one id:/,
    );
    expect(
      symbolText(
        'nothingLikeThis',
        queries.codeSymbol({ id: 'nothingLikeThis' }),
      ),
    ).toContain('Try code_search');
  });

  it('parses again only the files that changed', async () => {
    const unchanged = await runCodeIndex({
      repository,
      repos,
      now: () => now++,
    });
    expect(unchanged.rebuilt).toBe(false);

    writeFileSync(
      path.join(repos[0].path, 'src/pricing/total.ts'),
      `/** The order's total, with tax. */
export function computeTotal(lines: Line[], tax = 0): number {
  return lines.reduce((sum, line) => sum + line.price * line.quantity, 0) * (1 + tax);
}
`,
    );
    writeRepo(repos[0].path, {}, 'Tax');
    const changed = await runCodeIndex({ repository, repos, now: () => now++ });
    expect(changed.rebuilt).toBe(true);
    expect(changed.run.parsed).toBe(1);
    expect(queries.codeSearch({ query: 'tax' }).hits[0]?.signature).toBe(
      'export function computeTotal(lines: Line[], tax = 0): number',
    );
  });
});
