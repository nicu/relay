import { describe, expect, it } from 'vitest';
import { buildCodeGraph } from './build';
import type { CodeEdge, FactSymbol, FileFacts, IndexedFile } from './types';

const fn = (name: string, extra: Partial<FactSymbol> = {}): FactSymbol => ({
  name,
  qualified: extra.parent ? `${extra.parent}.${name}` : name,
  kind: 'function',
  signature: `function ${name}()`,
  doc: '',
  line: 1,
  endLine: 3,
  exported: true,
  ...extra,
});
const file = (
  repo: string,
  path: string,
  facts: Partial<FileFacts>,
): IndexedFile => ({
  repo,
  path,
  facts: { symbols: [], imports: [], calls: [], detected: [], ...facts },
});
const edgesOf = (files: IndexedFile[], kind: CodeEdge['kind']) =>
  buildCodeGraph(files)
    .edges.filter((edge) => edge.kind === kind)
    .map((edge) => `${edge.from} -> ${edge.to} (${edge.method})`);

describe('building the code graph', () => {
  it('resolves calls: same file exact, imported resolved, a unique name by name, a common one not', () => {
    const files = [
      file('r', 'a.ts', {
        symbols: [fn('main'), fn('local')],
        imports: [
          {
            specifier: './b.js',
            names: [{ imported: 'shared', local: 'other' }],
            line: 1,
          },
        ],
        calls: [
          { callee: 'local', from: 'main', line: 2 },
          { callee: 'other', from: 'main', line: 2 },
          { callee: 'somewhere.unique', from: 'main', line: 3 },
          { callee: 'list.map', from: 'main', line: 3 },
        ],
      }),
      file('r', 'b.ts', { symbols: [fn('shared')] }),
      file('r', 'c.ts', {
        symbols: [
          fn('Thing', { kind: 'class' }),
          fn('unique', { kind: 'method', parent: 'Thing' }),
          fn('map', { kind: 'method', parent: 'Thing' }),
        ],
      }),
    ];
    expect(edgesOf(files, 'calls')).toEqual([
      'r/a.ts#main -> r/a.ts#local (exact)',
      'r/a.ts#main -> r/b.ts#shared (resolved)',
      'r/a.ts#main -> r/c.ts#Thing.unique (name-match)',
    ]);
    expect(edgesOf(files, 'imports')).toEqual(['r/a.ts -> r/b.ts (resolved)']);
  });

  it('follows re-exports and namespace imports', () => {
    const files = [
      file('r', 'app.ts', {
        symbols: [fn('main')],
        imports: [
          {
            specifier: './lib',
            names: [{ imported: 'total', local: 'total' }],
            line: 1,
          },
          { specifier: './lib/total', names: [], namespace: 'money', line: 2 },
        ],
        calls: [
          { callee: 'total', from: 'main', line: 3 },
          { callee: 'money.total', from: 'main', line: 4 },
        ],
      }),
      file('r', 'lib/index.ts', {
        imports: [
          {
            specifier: './total',
            names: [],
            reexport: true,
            all: true,
            line: 1,
          },
        ],
      }),
      file('r', 'lib/total.ts', { symbols: [fn('total')] }),
    ];
    expect(edgesOf(files, 'calls')).toEqual([
      'r/app.ts#main -> r/lib/total.ts#total (resolved)',
    ]);
  });

  it('links an interface to its implementations, method to method, by bases and by DI', () => {
    const files = [
      file('r', 'repo.ts', {
        symbols: [
          fn('Repo', { kind: 'interface' }),
          fn('find', { kind: 'method', parent: 'Repo' }),
        ],
      }),
      file('r', 'sql.ts', {
        symbols: [
          fn('SqlRepo', { kind: 'class', bases: ['Repo'] }),
          fn('find', { kind: 'method', parent: 'SqlRepo' }),
        ],
        imports: [
          {
            specifier: './repo',
            names: [{ imported: 'Repo', local: 'Repo' }],
            line: 1,
          },
        ],
      }),
      file('r', 'Startup.cs', {
        namespace: 'Shop',
        symbols: [
          fn('IClock', { kind: 'interface' }),
          fn('Clock', { kind: 'class' }),
        ],
        detected: [
          {
            detector: 'aspnet-di',
            kind: 'di',
            line: 4,
            from: null,
            fields: { interface: 'IClock', implementation: 'Clock' },
          },
        ],
      }),
    ];
    expect(edgesOf(files, 'implements')).toEqual([
      'r/repo.ts#Repo -> r/sql.ts#SqlRepo (resolved)',
      'r/repo.ts#Repo.find -> r/sql.ts#SqlRepo.find (resolved)',
      'r/Startup.cs#IClock -> r/Startup.cs#Clock (resolved)',
    ]);
  });

  it('makes routes from every style and links calls in other repositories by their paths', () => {
    const graph = buildCodeGraph([
      file('api', 'app/api/orders/[id]/route.ts', {
        symbols: [
          fn('GET', { exported: true }),
          fn('helper', { exported: false }),
        ],
      }),
      file('api', 'Controllers/OrdersController.cs', {
        symbols: [
          fn('OrdersController', { kind: 'class' }),
          fn('List', { kind: 'method', parent: 'OrdersController' }),
        ],
        detected: [
          {
            detector: 'aspnet-controller',
            kind: 'route-prefix',
            line: 2,
            from: 'OrdersController',
            fields: { path: 'api/[controller]' },
            range: [1, 10],
            decorates: true,
          },
          {
            detector: 'aspnet-action',
            kind: 'route',
            line: 4,
            from: 'OrdersController.List',
            fields: { method: 'HttpGet' },
            decorates: true,
          },
        ],
      }),
      file('web', 'src/load.ts', {
        symbols: [fn('load'), fn('ping')],
        detected: [
          {
            detector: 'fetch',
            kind: 'http-call',
            line: 2,
            from: 'load',
            fields: { url: '/api/orders/${id}' },
          },
          {
            detector: 'axios',
            kind: 'http-call',
            line: 3,
            from: 'load',
            fields: { method: 'get', url: '/api/Orders' },
          },
          {
            detector: 'fetch',
            kind: 'http-call',
            line: 5,
            from: 'ping',
            fields: { url: 'https://status.example/ping', verb: 'POST' },
          },
          {
            detector: 'run-command',
            kind: 'command-run',
            line: 6,
            from: 'ping',
            fields: { id: 'app.refresh' },
          },
        ],
      }),
    ]);
    const routes = graph.nodes
      .filter((one) => one.kind === 'route')
      .map((one) => one.label);
    expect(routes).toEqual(['GET /api/orders/:param', 'GET /api/Orders']);
    const out = (kind: CodeEdge['kind']) =>
      graph.edges
        .filter((one) => one.kind === kind)
        .map((one) => `${one.from} -> ${one.to} (${one.method})`);
    expect(out('handles')).toEqual([
      'route:api:GET /api/orders/:param -> api/app/api/orders/[id]/route.ts#GET (exact)',
      'route:api:GET /api/Orders -> api/Controllers/OrdersController.cs#OrdersController.List (exact)',
    ]);
    expect(out('requests')).toEqual([
      'web/src/load.ts#load -> route:api:GET /api/orders/:param (resolved)',
      'web/src/load.ts#load -> route:api:GET /api/Orders (resolved)',
      'web/src/load.ts#ping -> endpoint:POST https://status.example/ping (exact)',
    ]);
    expect(out('runs')).toEqual([
      'web/src/load.ts#ping -> command:app.refresh (exact)',
    ]);
  });
});
