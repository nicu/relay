import { describe, expect, it } from 'vitest';
import {
  buildDiagram,
  diagramPage,
  isCallable,
  topicSeeds,
  hostOf,
  memoryDiagramSource,
  normalizeSpec,
  specOfPage,
  splitRoot,
} from './diagram';
import { applyChoice, applyOverlays, overlayOf } from './diagram-choice';
import { diagramSpecInMermaid, toMermaid } from './diagram-mermaid';
import { signatureTypes } from './signatures';
import type { CodeEdge, CodeGraph, CodeNode } from './types';

const file = (repo: string, path: string): CodeNode => ({
  id: `${repo}/${path}`,
  kind: 'file',
  label: path,
  repo,
  path,
});
const symbol = (
  repo: string,
  path: string,
  qualified: string,
  extra: Partial<CodeNode> = {},
): CodeNode => ({
  id: `${repo}/${path}#${qualified}`,
  kind: 'symbol',
  label: qualified,
  repo,
  path,
  line: 1,
  ...extra,
});
const route = (repo: string, label: string): CodeNode => ({
  id: `route:${repo}:${label}`,
  kind: 'route',
  label,
  repo,
});
const edge = (
  from: string,
  to: string,
  kind: CodeEdge['kind'],
  method: CodeEdge['method'] = 'resolved',
  line?: number,
): CodeEdge => ({
  from,
  to,
  kind,
  method,
  ...(line ? { at: { file: from.split('#')[0], line } } : {}),
});

// shop: a controller → service → repo interface, bound to a SQL repo that
// calls billing over HTTP and an outside host; web calls shop's route.
const CTRL = symbol(
  'shop',
  'src/orders/controller.ts',
  'OrdersController.find',
  {
    signature: "find(@Param('id') id: string): Promise<Order>",
  },
);
const SVC = symbol('shop', 'src/orders/service.ts', 'OrdersService.find');
const SVC_HELPER = symbol(
  'shop',
  'src/orders/service.ts',
  'OrdersService.check',
);
const REPO_IF = symbol('shop', 'src/orders/service.ts', 'OrdersRepo.find');
const SQL = symbol('shop', 'src/data/sql.ts', 'SqlOrdersRepo.find');
const INVOICE = symbol(
  'billing',
  'Controllers/Invoices.cs',
  'InvoicesController.Get',
  {
    signature: 'public async Task<ActionResult<Invoice>> Get(string id)',
  },
);
const LOAD = symbol('web', 'src/api.ts', 'loadOrder');
const GET_ORDER = route('shop', 'GET /orders/:param');
const GET_INVOICE = route('billing', 'GET /api/invoices/:param');
const STRIPE: CodeNode = {
  id: 'endpoint:POST https://api.stripe.com/v1/charges',
  kind: 'endpoint',
  label: 'POST https://api.stripe.com/v1/charges',
};

const FILES = [
  file('shop', 'src/orders/controller.ts'),
  file('shop', 'src/orders/service.ts'),
  file('shop', 'src/data/sql.ts'),
  file('shop', 'src/data/pool.ts'),
  file('shop', 'src/main.ts'),
  file('billing', 'Controllers/Invoices.cs'),
  file('web', 'src/api.ts'),
];

const GRAPH: CodeGraph = {
  nodes: [
    ...FILES,
    CTRL,
    SVC,
    SVC_HELPER,
    REPO_IF,
    SQL,
    INVOICE,
    LOAD,
    GET_ORDER,
    GET_INVOICE,
    STRIPE,
  ],
  edges: [
    edge(
      'shop/src/orders/controller.ts',
      'shop/src/orders/service.ts',
      'imports',
    ),
    edge('shop/src/data/sql.ts', 'shop/src/orders/service.ts', 'imports'),
    edge('shop/src/data/sql.ts', 'shop/src/data/pool.ts', 'imports'),
    edge('shop/src/main.ts', 'shop/src/orders/controller.ts', 'imports'),
    edge('shop/src/main.ts', 'shop/src/data/sql.ts', 'imports'),
    edge('shop/src/orders/controller.ts', CTRL.id, 'contains', 'exact'),
    edge('shop/src/orders/service.ts', SVC.id, 'contains', 'exact'),
    edge('shop/src/orders/service.ts', SVC_HELPER.id, 'contains', 'exact'),
    edge('shop/src/orders/service.ts', REPO_IF.id, 'contains', 'exact'),
    edge('shop/src/data/sql.ts', SQL.id, 'contains', 'exact'),
    edge(GET_ORDER.id, CTRL.id, 'handles', 'exact'),
    edge(GET_INVOICE.id, INVOICE.id, 'handles', 'exact'),
    edge(CTRL.id, SVC.id, 'calls', 'resolved', 10),
    edge(SVC.id, SVC_HELPER.id, 'calls', 'exact', 4),
    edge(SVC.id, REPO_IF.id, 'calls', 'resolved', 5),
    edge(REPO_IF.id, SQL.id, 'implements', 'resolved'),
    edge(SQL.id, GET_INVOICE.id, 'requests', 'resolved', 3),
    edge(SQL.id, STRIPE.id, 'requests', 'resolved', 4),
    edge(LOAD.id, GET_ORDER.id, 'requests', 'name-match', 2),
  ],
};
const source = memoryDiagramSource(GRAPH);

describe('view specs', () => {
  it('have one written form, kept in a page id', () => {
    const spec = normalizeSpec({
      kind: 'modules',
      root: ' shop/src ',
      depth: 9,
      overlays: ['issues', 'issues'],
      exclude: [],
    });
    expect(spec).toEqual({
      kind: 'modules',
      root: 'shop/src',
      depth: 6,
      overlays: ['issues'],
    });
    expect(specOfPage(diagramPage(spec))).toEqual(spec);
    expect(specOfPage('diagram:{"kind":"nope"}')).toBeNull();
    expect(specOfPage('diagram:not json')).toBeNull();
    expect(specOfPage('my-work')).toBeNull();
  });

  it('read a root as a repository and a folder', () => {
    expect(splitRoot('shop/src/orders/')).toEqual({
      repo: 'shop',
      folder: 'src/orders',
    });
    expect(splitRoot('shop')).toEqual({ repo: 'shop', folder: '' });
    expect(splitRoot(undefined)).toEqual({ folder: '' });
  });
});

describe('a module map', () => {
  it('draws folders as nodes, their imports between them, parent folders as layers', () => {
    const model = buildDiagram(source, {
      kind: 'modules',
      root: 'shop',
      depth: 2,
    });
    expect(
      model.nodes.map((node) => [node.id, node.label, node.group, node.detail]),
    ).toEqual([
      ['module:shop/src', 'src', 'group:shop/src', ['1 file']],
      ['module:shop/src/data', 'data', 'group:shop/src', ['2 files']],
      ['module:shop/src/orders', 'orders', 'group:shop/src', ['2 files']],
    ]);
    expect(model.groups).toEqual([{ id: 'group:shop/src', label: 'src' }]);
    expect(model.edges).toEqual([
      {
        from: 'module:shop/src',
        to: 'module:shop/src/data',
        kind: 'imports',
        method: 'resolved',
        weight: 1,
      },
      {
        from: 'module:shop/src',
        to: 'module:shop/src/orders',
        kind: 'imports',
        method: 'resolved',
        weight: 1,
      },
      {
        from: 'module:shop/src/data',
        to: 'module:shop/src/orders',
        kind: 'imports',
        method: 'resolved',
        weight: 1,
      },
    ]);
    // A folder opens as a folder.
    expect(model.nodes[1].open).toEqual({ repo: 'shop', path: 'src/data/' });
  });

  it('collapses below its depth, and is the same every time', () => {
    const shallow = buildDiagram(source, {
      kind: 'modules',
      root: 'shop',
      depth: 1,
    });
    expect(shallow.nodes.map((node) => node.id)).toEqual(['module:shop/src']);
    expect(
      buildDiagram(source, { kind: 'modules', root: 'shop', depth: 1 }),
    ).toEqual(shallow);
  });

  it('joins folders by calls when asked, and leaves out what a filter excludes', () => {
    const calls = buildDiagram(source, {
      kind: 'modules',
      root: 'shop/src',
      depth: 1,
      edges: ['calls', 'implements'],
    });
    // Calls inside a folder join nothing; the interface's binding crosses.
    expect(
      calls.edges.map((one) => `${one.from} ${one.kind} ${one.to}`),
    ).toEqual(['module:shop/src/orders implements module:shop/src/data']);
    const excluded = buildDiagram(source, {
      kind: 'modules',
      root: 'shop',
      exclude: ['shop/src/data'],
    });
    expect(excluded.nodes.map((node) => node.id)).not.toContain(
      'module:shop/src/data',
    );
    expect(excluded.notes[0]).toMatch(/links? to files outside shop not drawn/);
  });

  it('says when nothing is under its root', () => {
    expect(
      buildDiagram(source, { kind: 'modules', root: 'nope' }).notes,
    ).toEqual(['No indexed files under nope.']);
  });
});

describe('a route catalogue', () => {
  it('lists routes with their handler and types, grouped by service and controller, with their callers', () => {
    const model = buildDiagram(source, { kind: 'routes' });
    const order = model.nodes.find((node) => node.id === GET_ORDER.id)!;
    expect(order.detail).toEqual(['OrdersController.find', '→ Order']);
    expect(order.group).toBe('group:shop#OrdersController');
    expect(order.open).toEqual({
      repo: 'shop',
      path: 'src/orders/controller.ts',
      line: 1,
    });
    const invoice = model.nodes.find((node) => node.id === GET_INVOICE.id)!;
    expect(invoice.detail).toEqual(['InvoicesController.Get', '→ Invoice']);
    expect(model.edges).toContainEqual({
      from: LOAD.id,
      to: GET_ORDER.id,
      kind: 'requests',
      method: 'name-match',
      weight: 1,
    });
    expect(model.groups).toContainEqual({
      id: 'group:shop#OrdersController',
      label: 'OrdersController',
      parent: 'group:shop',
    });
  });

  it('keeps one repository, and only sure edges when asked', () => {
    const model = buildDiagram(source, {
      kind: 'routes',
      root: 'shop',
      methods: ['exact', 'resolved'],
    });
    expect(model.nodes.map((node) => node.id)).toEqual([GET_ORDER.id]);
    expect(model.edges).toEqual([]);
  });
});

describe('a route’s sequence', () => {
  it('follows the handler across classes, through DI, into another service and out to a host', () => {
    const model = buildDiagram(
      source,
      { kind: 'sequence', root: 'GET /orders/:param' },
      { root: GET_ORDER },
    );
    expect(model.layout).toBe('sequence');
    expect(
      model.edges.map(
        (one) => `${one.order}. ${one.from} → ${one.to}: ${one.label}`,
      ),
    ).toEqual([
      '1. actor:caller → shop/src/orders/controller.ts#OrdersController: GET /orders/:param',
      '2. shop/src/orders/controller.ts#OrdersController → shop/src/orders/service.ts#OrdersService: find()',
      '3. shop/src/orders/service.ts#OrdersService → shop/src/data/sql.ts#SqlOrdersRepo: find() via OrdersRepo.find',
      '4. shop/src/data/sql.ts#SqlOrdersRepo → billing/Controllers/Invoices.cs#InvoicesController: GET /api/invoices/:param',
      '5. shop/src/data/sql.ts#SqlOrdersRepo → host:api.stripe.com: POST https://api.stripe.com/v1/charges',
    ]);
    // A call inside one class (find → check) is no step.
    expect(model.nodes.map((node) => node.label)).toEqual([
      'Caller',
      'OrdersController',
      'OrdersService',
      'SqlOrdersRepo',
      'InvoicesController',
      'api.stripe.com',
    ]);
    expect(model.groups.map((group) => group.id)).toEqual([
      'group:billing',
      'group:shop',
    ]);
  });

  it('stops at its depth', () => {
    const model = buildDiagram(
      source,
      { kind: 'sequence', root: 'x', depth: 1 },
      { root: GET_ORDER },
    );
    expect(model.edges).toHaveLength(2);
  });

  it('says when it has nowhere to start', () => {
    expect(
      buildDiagram(source, { kind: 'sequence', root: 'nope' }).notes,
    ).toEqual(['Nothing in the code index is named nope.']);
  });
});

describe('services', () => {
  it('draws repositories and the HTTP calls between them, and hosts outside', () => {
    const model = buildDiagram(source, { kind: 'services' });
    expect(model.nodes.map((node) => node.id)).toEqual([
      'service:billing',
      'service:shop',
      'service:web',
      'host:api.stripe.com',
    ]);
    expect(
      model.edges.map((one) => `${one.from} → ${one.to}: ${one.label}`),
    ).toEqual([
      'service:shop → host:api.stripe.com: POST https://api.stripe.com/v1/charges',
      'service:shop → service:billing: GET /api/invoices/:param',
      'service:web → service:shop: GET /orders/:param',
    ]);
  });

  it('names a URL’s host', () => {
    expect(hostOf('GET https://api.x.com/a')).toBe('api.x.com');
    expect(hostOf('GET /a')).toBe('external');
  });
});

describe('an epic’s diagram', () => {
  it('draws the changed files, marked, and the files they import or are imported by', () => {
    const model = buildDiagram(
      source,
      { kind: 'epic', root: 'PAY-1' },
      {
        focus: [
          { repo: 'shop', path: 'src/data/sql.ts', commits: 3, issues: 2 },
          { repo: 'shop', path: 'src/gone.ts', commits: 1, issues: 1 },
        ],
      },
    );
    expect(model.nodes.map((node) => [node.id, !!node.focus])).toEqual([
      ['shop/src/data/pool.ts', false],
      ['shop/src/data/sql.ts', true],
      ['shop/src/main.ts', false],
      ['shop/src/orders/service.ts', false],
    ]);
    expect(model.nodes[1].detail).toEqual(['3 commits']);
    expect(model.groups.map((group) => group.label)).toEqual([
      'shop/src',
      'shop/src/data',
      'shop/src/orders',
    ]);
    expect(model.notes).toEqual([
      '1 changed file isn’t in the code index (gone, or not code it reads).',
    ]);
  });

  it('draws only the changed files at depth 0, and says when there are none', () => {
    const only = buildDiagram(
      source,
      { kind: 'epic', root: 'PAY-1', depth: 0 },
      {
        focus: [
          { repo: 'shop', path: 'src/data/sql.ts', commits: 1, issues: 1 },
        ],
      },
    );
    expect(only.nodes.map((node) => node.id)).toEqual(['shop/src/data/sql.ts']);
    expect(
      buildDiagram(source, { kind: 'epic', root: 'PAY-1' }).notes[0],
    ).toMatch(/No commit naming PAY-1/);
  });
});

describe('a model’s choice', () => {
  const model = buildDiagram(source, { kind: 'services' });

  it('keeps only nodes the diagram has, and names groups of them', () => {
    const { model: chosen, ignored } = applyChoice(model, {
      keep: ['service:shop', 'service:billing', 'service:invented'],
      groups: [
        {
          name: ' Backend ',
          ids: ['service:shop', 'service:billing', 'service:invented'],
        },
      ],
    });
    expect(ignored).toEqual(['service:invented']);
    expect(chosen.nodes.map((node) => [node.id, node.group])).toEqual([
      ['service:billing', 'named:1'],
      ['service:shop', 'named:1'],
    ]);
    expect(chosen.groups).toEqual([{ id: 'named:1', label: 'Backend' }]);
    expect(chosen.edges.map((one) => `${one.from} ${one.to}`)).toEqual([
      'service:shop service:billing',
    ]);
  });

  it('never adds a node or an edge, and keeps everything when nothing it knows is kept', () => {
    const { model: chosen } = applyChoice(model, { keep: ['made:up'] });
    expect(chosen.nodes).toEqual(model.nodes);
    expect(chosen.edges).toEqual(model.edges);
  });
});

describe('overlays', () => {
  it('count the issues that changed a file and its recent commits', () => {
    const now = Date.UTC(2026, 10, 11);
    const day = 24 * 60 * 60 * 1000;
    const commit = (at: number) => ({
      repo: 'shop',
      sha: String(at),
      subject: 'x',
      at,
      author: null,
      merged: true,
      release: null,
      keys: ['PAY-1'],
      files: 1,
    });
    const overlay = overlayOf(
      {
        repo: 'shop',
        path: 'src/data/',
        commits: [commit(now - day), commit(now - 90 * day)],
        issues: [
          {
            issue: {
              key: 'PAY-1',
              summary: '',
              type: 'Story',
              status: 'Done',
              category: 'done',
            },
            commits: 2,
          },
        ],
      },
      now,
    );
    expect(overlay).toEqual({ issues: 1, commits: 1, keys: ['PAY-1'] });
    const model = buildDiagram(source, { kind: 'modules', root: 'shop' });
    const laid = applyOverlays(
      model,
      new Map([['module:shop/src/data', overlay]]),
    );
    expect(laid.nodes[1].overlay).toEqual(overlay);
    expect(toMermaid(laid)).toContain('1 issue · 1 recent commit');
  });
});

describe('Mermaid', () => {
  it('writes a flowchart with nested groups, counts and dashed name-matches', () => {
    expect(
      toMermaid(buildDiagram(source, { kind: 'modules', root: 'shop' })),
    ).toBe(
      [
        '%% Module map · shop: generated by Relay from the code index',
        '%% relay-diagram {"kind":"modules","root":"shop"}',
        'flowchart TB',
        '  subgraph g1["src"]',
        '    n1["src<br/><small>1 file</small>"]',
        '    n2["data<br/><small>2 files</small>"]',
        '    n3["orders<br/><small>2 files</small>"]',
        '  end',
        '  n1 --> n2',
        '  n1 --> n3',
        '  n2 --> n3',
      ].join('\n'),
    );
    const routes = toMermaid(buildDiagram(source, { kind: 'routes' }));
    expect(routes).toContain('flowchart LR');
    expect(routes).toContain(
      '(["GET /orders/:param<br/><small>OrdersController.find</small><br/><small>→ Order</small>"])',
    );
    expect(routes).toMatch(/n\d+ -\.-> n\d+/);
  });

  it('writes a sequence with participants boxed by repository', () => {
    const text = toMermaid(
      buildDiagram(
        source,
        { kind: 'sequence', root: 'GET /orders/:param' },
        { root: GET_ORDER },
      ),
    );
    expect(text.split('\n').slice(2)).toEqual([
      'sequenceDiagram',
      '  actor p1 as Caller',
      '  participant p6 as api.stripe.com',
      '  box billing',
      '    participant p5 as InvoicesController',
      '  end',
      '  box shop',
      '    participant p2 as OrdersController',
      '    participant p3 as OrdersService',
      '    participant p4 as SqlOrdersRepo',
      '  end',
      '  p1-)p2: GET /orders/:param',
      '  p2->>p3: find()',
      '  p3->>p4: find() via OrdersRepo.find',
      '  p4-)p5: GET /api/invoices/:param',
      '  p4-)p6: POST https://api.stripe.com/v1/charges',
    ]);
  });

  it('escapes what Mermaid would read as syntax', () => {
    const text = toMermaid({
      spec: { kind: 'services' },
      title: 'Services',
      layout: 'flow',
      nodes: [{ id: 'a', kind: 'service', label: 'say "hi" <b>|' }],
      edges: [],
      groups: [],
      notes: [],
    });
    expect(text).toContain('n1[["say #quot;hi#quot; #lt;b#gt;#124;"]]');
  });
});

describe('a handler’s types', () => {
  it('reads TypeScript and C# signatures', () => {
    expect(
      signatureTypes("find(@Param('id') id: string): Promise<Order>"),
    ).toEqual({ response: 'Order' });
    expect(
      signatureTypes('create(@Body() dto: CreateOrder): Promise<Order>'),
    ).toEqual({
      request: 'CreateOrder',
      response: 'Order',
    });
    expect(
      signatureTypes(
        'export function createOrder(req: Request, res: Response)',
      ),
    ).toEqual({});
    expect(
      signatureTypes('public async Task<ActionResult<Invoice>> Get(string id)'),
    ).toEqual({
      response: 'Invoice',
    });
    expect(
      signatureTypes(
        'public IActionResult Post([FromBody] CreateInvoice body)',
      ),
    ).toEqual({ request: 'CreateInvoice' });
    expect(signatureTypes(undefined)).toEqual({});
  });
});

describe('a topic', () => {
  // checkout: pay3DS calls authorize (resolved), which calls a local
  // setter by name only (`setStatus`, also in maps); a type and a test
  // named like it are never where it starts.
  const PAY = symbol('web', 'src/pay.ts', 'usePayment.pay3DS', {
    symbolKind: 'method',
  });
  const AUTH = symbol('web', 'src/auth3ds.ts', 'authorize3DS', {
    symbolKind: 'function',
  });
  const SET = symbol('web', 'src/maps.ts', 'setStatus', {
    symbolKind: 'function',
  });
  const STRIPE = symbol('web', 'src/stripe.ts', 'confirmCard', {
    symbolKind: 'function',
  });
  const TYPE = symbol('web', 'src/types.ts', 'ThreeDSProvider', {
    symbolKind: 'type',
  });
  const TEST = symbol('web', 'src/pay.test.ts', 'pay3DSWorks', {
    symbolKind: 'function',
  });
  const graph: CodeGraph = {
    nodes: [PAY, AUTH, SET, STRIPE, TYPE, TEST],
    edges: [
      edge(PAY.id, AUTH.id, 'calls', 'resolved'),
      edge(AUTH.id, SET.id, 'calls', 'name-match'),
      edge(AUTH.id, STRIPE.id, 'calls', 'name-match'),
    ],
  };
  const topicSource = memoryDiagramSource(graph);
  const search = (query: string) =>
    query === '3ds' ? [TYPE, TEST, AUTH, PAY] : query === 'pay' ? [PAY] : [];

  it('starts from the functions its most specific word names, not types or tests', () => {
    expect(isCallable(TYPE)).toBe(false);
    expect(isCallable(TEST)).toBe(false);
    // `pay` finds one, so it leads; `3ds` adds the rest.
    expect(topicSeeds(['3ds', 'pay'], search).map((n) => n.id)).toEqual([
      PAY.id,
    ]);
    expect(topicSeeds(['3ds'], search).map((n) => n.id)).toEqual([
      AUTH.id,
      PAY.id,
    ]);
    expect(
      topicSeeds(['3ds'], search, 12, (node) => (node === PAY ? 1 : 0)).map(
        (n) => n.id,
      ),
    ).toEqual([PAY.id, AUTH.id]);
    expect(topicSeeds(['nothing'], search)).toEqual([]);
  });

  it('draws them, their calls, and a call by name only to a name one symbol has', () => {
    const model = buildDiagram(
      topicSource,
      { kind: 'topic', root: '3ds handling' },
      {
        seeds: [AUTH, PAY],
        uniqueName: (name) => name === 'confirmCard',
      },
    );
    expect(model.title).toBe('Code about · 3ds handling');
    expect(model.nodes.map((n) => [n.id, !!n.focus])).toEqual([
      [AUTH.id, true],
      [PAY.id, true],
      [STRIPE.id, false],
    ]);
    expect(model.edges.map((e) => [e.from, e.to, e.method])).toEqual([
      [AUTH.id, STRIPE.id, 'name-match'],
      [PAY.id, AUTH.id, 'resolved'],
    ]);
    expect(model.groups.map((g) => g.label)).toEqual([
      'web/src/auth3ds.ts',
      'web/src/pay.ts',
      'web/src/stripe.ts',
    ]);
  });

  it('says so when its words name no function', () => {
    const model = buildDiagram(
      topicSource,
      { kind: 'topic', root: 'refunds' },
      { seeds: [] },
    );
    expect(model.nodes).toEqual([]);
    expect(model.notes[0]).toMatch(/named like “refunds”/);
  });

  it('carries its spec in its Mermaid, for Open diagram', () => {
    const model = buildDiagram(
      topicSource,
      { kind: 'topic', root: '3ds' },
      { seeds: [PAY] },
    );
    expect(diagramSpecInMermaid(toMermaid(model))).toEqual({
      kind: 'topic',
      root: '3ds',
    });
    expect(diagramSpecInMermaid('flowchart TB\n  a --> b')).toBeNull();
    expect(diagramSpecInMermaid('%% relay-diagram {"kind":"nope"}')).toBeNull();
  });
});
