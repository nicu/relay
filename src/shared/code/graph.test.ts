import { describe, expect, it } from 'vitest';
import {
  around,
  memoryGraph,
  neighbours,
  paths,
  subgraph,
  trace,
} from './graph';
import type { CodeEdge, CodeGraph, CodeNode } from './types';

const node = (id: string, repo = 'shop', path = 'src/a.ts'): CodeNode => ({
  id,
  kind: id.startsWith('route:') ? 'route' : 'symbol',
  label: id.startsWith('route:')
    ? id.split(':').slice(2).join(':')
    : id.split('#').pop()!,
  repo,
  path,
});
const edge = (
  from: string,
  to: string,
  kind: CodeEdge['kind'] = 'calls',
  method: CodeEdge['method'] = 'exact',
): CodeEdge => ({
  from,
  to,
  kind,
  method,
});

// route → handler → service → (repo interface → impl), service → helper; helper → service (a cycle).
const GRAPH: CodeGraph = {
  nodes: [
    node('route:shop:GET /orders'),
    node('shop/src/a.ts#handler'),
    node('shop/src/b.ts#service', 'shop', 'src/b.ts'),
    node('shop/src/b.ts#helper', 'shop', 'src/b.ts'),
    node('shop/src/c.ts#Repo.find', 'shop', 'src/c.ts'),
    node('shop/src/d.ts#SqlRepo.find', 'shop', 'src/d.ts'),
    node('web/src/x.ts#load', 'web', 'src/x.ts'),
  ],
  edges: [
    edge('route:shop:GET /orders', 'shop/src/a.ts#handler', 'handles'),
    edge('shop/src/a.ts#handler', 'shop/src/b.ts#service', 'calls', 'resolved'),
    edge(
      'shop/src/b.ts#service',
      'shop/src/c.ts#Repo.find',
      'calls',
      'resolved',
    ),
    edge('shop/src/b.ts#service', 'shop/src/b.ts#helper'),
    edge(
      'shop/src/b.ts#helper',
      'shop/src/b.ts#service',
      'calls',
      'name-match',
    ),
    edge(
      'shop/src/c.ts#Repo.find',
      'shop/src/d.ts#SqlRepo.find',
      'implements',
      'resolved',
    ),
    edge('web/src/x.ts#load', 'route:shop:GET /orders', 'requests', 'resolved'),
  ],
};
const source = memoryGraph(GRAPH);

describe('graph queries', () => {
  it('finds neighbours by distance, either way, by kind and by method', () => {
    expect(
      neighbours(source, 'shop/src/b.ts#service').map((one) => [
        one.node.label,
        one.distance,
      ]),
    ).toEqual([
      ['Repo.find', 1],
      ['helper', 1],
    ]);
    expect(
      neighbours(source, 'shop/src/b.ts#service', {
        direction: 'in',
        depth: 3,
      }).map((one) => [one.node.label, one.distance]),
    ).toEqual([
      ['handler', 1],
      ['helper', 1],
      ['GET /orders', 2],
      ['load', 3],
    ]);
    expect(
      neighbours(source, 'shop/src/b.ts#service', {
        direction: 'both',
        methods: ['exact'],
      }).map((one) => one.node.label),
    ).toEqual(['helper']);
  });

  it('finds paths, shortest first, never through a node twice', () => {
    const found = paths(
      source,
      'web/src/x.ts#load',
      'shop/src/d.ts#SqlRepo.find',
    );
    expect(found.map((path) => path.map((one) => one.kind))).toEqual([
      ['requests', 'handles', 'calls', 'calls', 'implements'],
    ]);
    expect(
      paths(source, 'shop/src/d.ts#SqlRepo.find', 'web/src/x.ts#load'),
    ).toEqual([]);
    expect(
      paths(source, 'web/src/x.ts#load', 'shop/src/d.ts#SqlRepo.find', {
        maxDepth: 3,
      }),
    ).toEqual([]);
  });

  it('traces a tree, marking a node reached twice instead of repeating it', () => {
    const tree = trace(source, 'shop/src/b.ts#service', { depth: 3 })!;
    const lines: string[] = [];
    const walk = (at: typeof tree, depth: number) => {
      lines.push(
        `${'  '.repeat(depth)}${at.node.label}${at.repeated ? ' (again)' : ''}`,
      );
      for (const child of at.children) walk(child, depth + 1);
    };
    walk(tree, 0);
    expect(lines).toEqual([
      'service',
      '  Repo.find',
      '    SqlRepo.find',
      '  helper',
      '    service (again)',
    ]);
    expect(trace(source, 'nothing')).toBeNull();
  });

  it('cuts a subgraph by repository, folder, kind and method', () => {
    const shop = subgraph(GRAPH, {
      repos: ['shop'],
      edgeKinds: ['calls'],
      methods: ['resolved'],
    });
    expect(shop.nodes).toHaveLength(6);
    expect(shop.edges.map((one) => [one.from, one.to])).toEqual([
      ['shop/src/a.ts#handler', 'shop/src/b.ts#service'],
      ['shop/src/b.ts#service', 'shop/src/c.ts#Repo.find'],
    ]);
    expect(subgraph(GRAPH, { pathPrefix: 'src/b' }).edges).toHaveLength(2);
    expect(
      subgraph(GRAPH, { nodeKinds: ['route'] }).nodes.map((one) => one.id),
    ).toEqual(['route:shop:GET /orders']);
  });

  it('draws the graph around a node: it, its neighbours and the edges between them', () => {
    const near = around(source, 'shop/src/a.ts#handler', { direction: 'both' });
    expect(near.nodes.map((one) => one.label)).toEqual([
      'handler',
      'service',
      'GET /orders',
    ]);
    expect(near.edges.map((one) => one.kind)).toEqual(['calls', 'handles']);
  });
});
