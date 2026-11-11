// @vitest-environment node
// The Assistant's code_* tools as the worker makes them: over a code.db
// file opened read-only, their answers the short lines a small model reads.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ToolSet } from 'ai';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHOP_API, writeRepo } from '../../../../test/code/fixture';
import { runCodeIndex } from '../../../code/indexer';
import {
  createCodeIndexRepository,
  openCodeIndex,
} from '../../../db/code-index';
import { CODE_INDEX_TOOLS, createCodeIndexTools } from '../code-index';

let dir: string;
let tools: ToolSet;

const run = (name: string, input: Record<string, unknown>) =>
  tools[name].execute!(input, {
    toolCallId: 'call-1',
    messages: [],
    context: {},
  }) as Promise<string>;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-code-tools-'));
  const file = path.join(dir, 'code.db');
  await runCodeIndex({
    repository: createCodeIndexRepository(openCodeIndex(file)),
    repos: [
      {
        name: 'shop-api',
        path: writeRepo(path.join(dir, 'shop-api'), SHOP_API),
      },
    ],
    now: () => 1,
  });
  tools = createCodeIndexTools(file);
}, 60_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the Assistant’s code index tools', () => {
  it('are all there over a built index, and none without one', () => {
    expect(Object.keys(tools)).toEqual([...CODE_INDEX_TOOLS]);
    expect(createCodeIndexTools(path.join(dir, 'missing.db'))).toEqual({});
    expect(createCodeIndexTools(undefined)).toEqual({});
  });

  it('answer in short lines with places and ids', async () => {
    expect(await run('code_search', { query: 'order total' })).toContain(
      '- export function computeTotal(lines: Line[]): number — shop-api/src/pricing/total.ts:2 [id: shop-api/src/pricing/total.ts#computeTotal]',
    );
    expect(await run('code_symbol', { id: 'createOrder' })).toBe(
      [
        'export function createOrder(req: Request, res: Response) — shop-api/src/orders/create.ts:4 [id: shop-api/src/orders/create.ts#createOrder]',
        "Doc: Places an order from the cart's lines.",
        'Handles:',
        '- POST /api/orders — shop-api/src/server.ts:8 [id: route:shop-api:POST /api/orders]',
        'Calls:',
        '- export function computeTotal(lines: Line[]): number — shop-api/src/pricing/total.ts:2 (at shop-api/src/orders/create.ts:5) [id: shop-api/src/pricing/total.ts#computeTotal]',
      ].join('\n'),
    );
    expect(await run('code_routes', {})).toContain(
      '- POST /api/orders — createOrder shop-api/src/orders/create.ts:4',
    );
    expect(await run('code_flow', { route: 'POST /api/orders' })).toContain(
      'calls → export function computeTotal',
    );
  });

  it('draw a diagram, and narrow it only to nodes it has', async () => {
    const whole = await run('code_diagram', {
      kind: 'modules',
      root: 'shop-api',
    });
    expect(whole).toContain('```mermaid');
    expect(whole).toContain('- module:shop-api/src/orders: orders (4 files)');
    const narrowed = await run('code_diagram', {
      kind: 'modules',
      root: 'shop-api',
      keep: [
        'module:shop-api/src/orders',
        'module:shop-api/src/pricing',
        'invented',
      ],
      groups: [
        {
          name: 'Checkout',
          ids: ['module:shop-api/src/orders', 'module:shop-api/src/pricing'],
        },
      ],
    });
    expect(narrowed).toContain('subgraph g1["Checkout"]');
    expect(narrowed).toContain('Not in the diagram, ignored: invented');
    expect(narrowed).not.toContain('Nodes:');
    expect(
      await run('code_diagram', { kind: 'sequence', root: 'nothing' }),
    ).toBe('Nothing in the code index is named nothing.');
  });

  it('draws loose words as the code about them, not a one-box sequence', async () => {
    const asked = await run('code_diagram', {
      kind: 'sequence',
      root: 'order handling',
    });
    expect(asked).toContain('%% Code about · order handling');
    expect(asked).toContain(
      '“order handling” isn’t a route or a function that calls anything',
    );
    // The orders code, joined by its calls and its interface's implementation.
    expect(asked).toContain('find (OrdersController.find)');
    expect(asked).toContain('find (SqlOrdersRepo.find)');
    expect(asked).toMatch(/-->|==>/);
  });
});
