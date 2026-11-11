import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import type { DiagramModel } from '../../../shared/code/diagram';
import {
  diagramChoices,
  diagramSummary,
  issueOfShownPage,
  stepDepth,
  toggleOverlays,
} from '../diagramChoices';
import {
  elkGraphOf,
  layoutFromElk,
  nodeSize,
  sequenceLayout,
  type DiagramMetrics,
} from '../diagramLayout';

const METRICS: DiagramMetrics = { charW: 7, lineH: 16, pad: 8, gap: 24 };

const FLOW: DiagramModel = {
  spec: { kind: 'modules', root: 'shop' },
  title: 'Module map · shop',
  layout: 'flow',
  nodes: [
    { id: 'a', kind: 'module', label: 'data', group: 'g', detail: ['2 files'] },
    { id: 'b', kind: 'module', label: 'orders', group: 'g', focus: true },
    {
      id: 'c',
      kind: 'module',
      label: 'web',
      overlay: { issues: 2, commits: 1, keys: ['PAY-1'] },
    },
  ],
  edges: [
    {
      from: 'a',
      to: 'b',
      kind: 'imports',
      method: 'resolved',
      weight: 2,
      label: '2',
    },
    { from: 'c', to: 'a', kind: 'requests', method: 'name-match', weight: 1 },
  ],
  groups: [
    { id: 'g', label: 'src' },
    { id: 'empty', label: 'nothing in it' },
  ],
  notes: [],
};

describe('a flow’s layout', () => {
  it('sizes a node to its longest line, the overlay’s included', () => {
    expect(nodeSize(FLOW.nodes[0], METRICS)).toEqual({
      w: 7 * 7 + 16,
      h: 2 * 16 + 16,
    });
    expect(nodeSize(FLOW.nodes[2], METRICS).h).toBe(2 * 16 + 16);
  });

  it('hands ELK groups as compound nodes, without empty ones', () => {
    const graph = elkGraphOf(FLOW, METRICS);
    expect(graph.children!.map((child) => child.id)).toEqual(['g', 'c']);
    expect(graph.children![0].children!.map((child) => child.id)).toEqual([
      'a',
      'b',
    ]);
    expect(
      graph.edges!.map((edge) => [edge.sources[0], edge.targets[0]]),
    ).toEqual([
      ['a', 'b'],
      ['c', 'a'],
    ]);
    expect(graph.layoutOptions!['elk.direction']).toBe('DOWN');
  });

  it('turns ELK’s answer into boxes and lines from the root', async () => {
    const laid = await new ELK().layout(elkGraphOf(FLOW, METRICS));
    const layout = layoutFromElk(FLOW, laid, METRICS);
    expect(layout.groups.map((group) => group.label)).toEqual(['src']);
    expect(
      layout.nodes.map((node) => [node.id, node.tone, node.lines]),
    ).toEqual([
      ['a', 'plain', ['2 files']],
      ['b', 'focus', []],
      ['c', 'plain', ['2 issues · 1 recent commit']],
    ]);
    const group = layout.groups[0];
    // Grouped nodes sit inside their group, in root coordinates.
    for (const node of layout.nodes.slice(0, 2)) {
      expect(node.x).toBeGreaterThanOrEqual(group.x);
      expect(node.y).toBeGreaterThan(group.y);
      expect(node.x + node.w).toBeLessThanOrEqual(group.x + group.w);
    }
    expect(
      layout.edges.map((edge) => [edge.dashed, edge.outward, edge.label]),
    ).toEqual([
      [false, false, '2'],
      [true, true, undefined],
    ]);
    expect(layout.edges[0].points.length).toBeGreaterThanOrEqual(2);
    expect(layout.width).toBeGreaterThan(0);
  });
});

describe('a sequence’s layout', () => {
  it('puts parts across and steps down, numbered', () => {
    const model: DiagramModel = {
      ...FLOW,
      layout: 'sequence',
      spec: { kind: 'sequence', root: 'GET /x' },
      nodes: [
        { id: 'caller', kind: 'actor', label: 'Caller' },
        { id: 'ctrl', kind: 'symbol', label: 'Controller' },
      ],
      edges: [
        {
          from: 'caller',
          to: 'ctrl',
          kind: 'requests',
          method: 'exact',
          weight: 1,
          label: 'GET /x',
          order: 1,
        },
        {
          from: 'ctrl',
          to: 'caller',
          kind: 'calls',
          method: 'resolved',
          weight: 1,
          label: 'back()',
          order: 2,
        },
      ],
      groups: [],
    };
    const layout = sequenceLayout(model, METRICS);
    expect(layout.nodes.map((node) => node.tone)).toEqual(['actor', 'plain']);
    expect(layout.lifelines).toHaveLength(2);
    expect(layout.edges.map((edge) => edge.label)).toEqual([
      '1. GET /x',
      '2. back()',
    ]);
    const [first, second] = layout.edges;
    expect(second.points[0].y).toBeGreaterThan(first.points[0].y);
    expect(first.points[0].x).toBe(layout.lifelines[0].x);
    expect(first.points[1].x).toBe(layout.lifelines[1].x);
  });
});

describe('what Diagram… offers', () => {
  it('reads the shown issue from its page', () => {
    expect(issueOfShownPage('epic:PAY-1')).toBe('PAY-1');
    expect(issueOfShownPage('my-work')).toBeNull();
  });

  it('offers the shown issue’s code, the services, each repository’s maps', () => {
    expect(
      diagramChoices('epic:PAY-1', ['shop']).map((one) => one.label),
    ).toEqual([
      'Code of PAY-1',
      'Services',
      'Module map · shop',
      'Route catalogue · shop',
    ]);
    expect(diagramChoices('my-work', []).map((one) => one.label)).toEqual([
      'Services',
    ]);
  });

  it('steps depth within its kind’s range, and toggles overlays', () => {
    expect(stepDepth({ kind: 'modules' }, 1)).toEqual({
      kind: 'modules',
      depth: 3,
    });
    expect(stepDepth({ kind: 'epic', depth: 0 }, -1)).toBeNull();
    expect(stepDepth({ kind: 'services' }, 1)).toBeNull();
    const on = toggleOverlays({ kind: 'modules' });
    expect(on.overlays).toEqual(['issues', 'commits']);
    expect(toggleOverlays(on)).toEqual({ kind: 'modules' });
  });

  it('sums up what’s drawn', () => {
    expect(diagramSummary({ kind: 'modules' }, 3, 2)).toBe('3 nodes · depth 2');
    expect(diagramSummary({ kind: 'sequence' }, 3, 1)).toBe('1 step · depth 4');
    expect(diagramSummary({ kind: 'services' }, 1, 0)).toBe('1 node');
  });
});
