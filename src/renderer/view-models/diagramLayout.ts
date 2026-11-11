import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api';
import type { DiagramModel, DiagramNode } from '../../shared/code/diagram';
import { overlayLine } from '../../shared/code/diagram-mermaid';

// Where a diagram's parts are drawn (docs/plans/code-diagrams.md › Screens):
// a flow laid out by ELK's layered algorithm (the model as ELK's graph in,
// its answer as boxes and lines out), a sequence by its own rule (parts
// across, steps down). Pure: the hook runs ELK, the canvas draws this.

/** Sizes the layout reads from tokens (`useDiagramMetrics`). */
export interface DiagramMetrics {
  /** One character's width at the node's text size. */
  charW: number;
  /** One line of a node's text. */
  lineH: number;
  /** Inside a node or group. */
  pad: number;
  /** Between nodes, and between a sequence's steps. */
  gap: number;
}

export type PlacedTone = 'plain' | 'focus' | 'outside' | 'actor';

export interface PlacedNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  /** Lines under the label, the overlay's last. */
  lines: string[];
  tone: PlacedTone;
  /** A click opens something: a file's menu, a service's modules. */
  opens: boolean;
}

export interface PlacedGroup {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface PlacedEdge {
  id: string;
  points: { x: number; y: number }[];
  label?: string;
  labelAt?: { x: number; y: number };
  /** Found only by a name: may be wrong. */
  dashed: boolean;
  /** Leaves the process: an HTTP call, a command. */
  outward: boolean;
}

export interface DiagramLayout {
  width: number;
  height: number;
  groups: PlacedGroup[];
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  /** A sequence's lines down from each part. */
  lifelines: { id: string; x: number; y1: number; y2: number }[];
}

const toneOf = (node: DiagramNode): PlacedTone => {
  if (node.kind === 'actor') return 'actor';
  if (node.focus) return 'focus';
  return node.kind === 'host' ? 'outside' : 'plain';
};

const linesOf = (node: DiagramNode) => {
  const overlay = overlayLine(node);
  return [...(node.detail ?? []), ...(overlay ? [overlay] : [])];
};

/** A node's box: its longest line wide, a line per text line tall. */
export function nodeSize(
  node: DiagramNode,
  metrics: DiagramMetrics,
): { w: number; h: number } {
  const lines = [node.label, ...linesOf(node)];
  const widest = Math.max(...lines.map((line) => line.length));
  return {
    w: Math.ceil(widest * metrics.charW + metrics.pad * 2),
    h: Math.ceil(lines.length * metrics.lineH + metrics.pad * 2),
  };
}

const opens = (node: DiagramNode) => !!node.open || node.kind === 'service';

/** The model as ELK's graph: groups as compound nodes, edges at the root. */
export function elkGraphOf(
  model: DiagramModel,
  metrics: DiagramMetrics,
): ElkNode {
  const lr = model.spec.kind === 'services' || model.spec.kind === 'routes';
  const known = new Set(model.groups.map((group) => group.id));
  const compound = new Map<string, ElkNode>(
    model.groups.map((group) => [
      group.id,
      {
        id: group.id,
        labels: [
          {
            text: group.label,
            width: group.label.length * metrics.charW,
            height: metrics.lineH,
          },
        ],
        layoutOptions: {
          'elk.padding': `[top=${metrics.lineH + metrics.pad * 2},left=${metrics.pad},bottom=${metrics.pad},right=${metrics.pad}]`,
          'elk.nodeLabels.placement': 'INSIDE V_TOP H_LEFT',
        },
        children: [],
      },
    ]),
  );
  const root: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': lr ? 'RIGHT' : 'DOWN',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': String(metrics.gap),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(metrics.gap * 2),
      'elk.spacing.edgeLabel': String(metrics.pad / 2),
      'elk.edgeLabels.placement': 'CENTER',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.json.shapeCoords': 'ROOT',
      'elk.json.edgeCoords': 'ROOT',
    },
    children: [],
    edges: [],
  };
  const parentOf = (group: string | undefined) =>
    group && known.has(group) ? compound.get(group)! : root;
  for (const group of model.groups)
    parentOf(group.parent).children!.push(compound.get(group.id)!);
  for (const node of model.nodes) {
    const { w, h } = nodeSize(node, metrics);
    parentOf(node.group).children!.push({ id: node.id, width: w, height: h });
  }
  root.edges = model.edges.map((edge, i): ElkExtendedEdge => ({
    id: `e${i}`,
    sources: [edge.from],
    targets: [edge.to],
    ...(edge.label
      ? {
          labels: [
            {
              text: edge.label,
              width: edge.label.length * metrics.charW,
              height: metrics.lineH,
            },
          ],
        }
      : {}),
  }));
  // A group with nothing left in it would be an empty box.
  const prune = (node: ElkNode): boolean => {
    node.children = node.children?.filter(
      (child) => !compound.has(child.id) || prune(child),
    );
    return (node.children?.length ?? 0) > 0;
  };
  prune(root);
  return root;
}

/** ELK's answer as boxes and lines, every coordinate from the root. */
export function layoutFromElk(
  model: DiagramModel,
  laid: ElkNode,
  metrics: DiagramMetrics,
): DiagramLayout {
  const byId = new Map(model.nodes.map((node) => [node.id, node]));
  const groupLabel = new Map(
    model.groups.map((group) => [group.id, group.label]),
  );
  const groups: PlacedGroup[] = [];
  const nodes: PlacedNode[] = [];
  const visit = (shape: ElkNode) => {
    for (const child of shape.children ?? []) {
      const x = child.x ?? 0;
      const y = child.y ?? 0;
      const w = child.width ?? 0;
      const h = child.height ?? 0;
      const node = byId.get(child.id);
      if (node)
        nodes.push({
          id: node.id,
          x,
          y,
          w,
          h,
          label: node.label,
          lines: linesOf(node),
          tone: toneOf(node),
          opens: opens(node),
        });
      else {
        groups.push({
          id: child.id,
          x,
          y,
          w,
          h,
          label: groupLabel.get(child.id) ?? '',
        });
        visit(child);
      }
    }
  };
  visit(laid);
  const edges: PlacedEdge[] = (laid.edges ?? []).flatMap((edge, i) => {
    const source = model.edges[i];
    const section = edge.sections?.[0];
    if (!source || !section) return [];
    const label = edge.labels?.[0];
    return [
      {
        id: edge.id,
        points: [
          section.startPoint,
          ...(section.bendPoints ?? []),
          section.endPoint,
        ],
        ...(source.label ? { label: source.label } : {}),
        ...(label && source.label
          ? {
              labelAt: {
                x: (label.x ?? 0) + (label.width ?? 0) / 2,
                y: (label.y ?? 0) + (label.height ?? 0) / 2,
              },
            }
          : {}),
        dashed: source.method === 'name-match',
        outward: source.kind === 'requests' || source.kind === 'runs',
      },
    ];
  });
  return {
    width: Math.ceil((laid.width ?? 0) + metrics.pad),
    height: Math.ceil((laid.height ?? 0) + metrics.pad),
    groups,
    nodes,
    edges,
    lifelines: [],
  };
}

/**
 * A sequence: its parts across the top in the order they first take part,
 * a line down from each, and each step an arrow from line to line, one
 * row each, numbered.
 */
export function sequenceLayout(
  model: DiagramModel,
  metrics: DiagramMetrics,
): DiagramLayout {
  const sizes = model.nodes.map((node) => nodeSize(node, metrics));
  const labelW = Math.max(
    0,
    ...model.edges.map(
      (edge) => `${edge.order}. ${edge.label ?? ''}`.length * metrics.charW,
    ),
  );
  const columnW = Math.max(
    ...sizes.map((size) => size.w),
    labelW + metrics.pad * 2,
    1,
  );
  const top = Math.max(1, ...sizes.map((size) => size.h));
  const center = new Map<string, number>();
  const nodes: PlacedNode[] = model.nodes.map((node, i) => {
    const x = metrics.pad + i * (columnW + metrics.gap);
    center.set(node.id, x + columnW / 2);
    return {
      id: node.id,
      x: x + (columnW - sizes[i].w) / 2,
      y: metrics.pad,
      w: sizes[i].w,
      h: top,
      label: node.label,
      lines: linesOf(node),
      tone: toneOf(node),
      opens: opens(node),
    };
  });
  const rowH = metrics.lineH + metrics.gap;
  const firstRow = metrics.pad + top + metrics.gap;
  const edges: PlacedEdge[] = model.edges.flatMap((edge, i) => {
    const from = center.get(edge.from);
    const to = center.get(edge.to);
    if (from === undefined || to === undefined) return [];
    const y = firstRow + i * rowH + metrics.lineH;
    return [
      {
        id: `e${i}`,
        points: [
          { x: from, y },
          { x: to, y },
        ],
        label: `${edge.order ?? i + 1}. ${edge.label ?? edge.kind}`,
        labelAt: { x: (from + to) / 2, y: y - metrics.lineH / 2 },
        dashed: edge.method === 'name-match',
        outward: edge.kind !== 'calls',
      },
    ];
  });
  const bottom = firstRow + model.edges.length * rowH + metrics.pad;
  return {
    width: Math.ceil(
      metrics.pad * 2 + model.nodes.length * (columnW + metrics.gap),
    ),
    height: Math.ceil(bottom + metrics.pad),
    groups: [],
    nodes,
    edges,
    lifelines: model.nodes.map((node) => ({
      id: node.id,
      x: center.get(node.id)!,
      y1: metrics.pad + top,
      y2: bottom,
    })),
  };
}
