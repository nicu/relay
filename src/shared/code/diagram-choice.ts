// What may change a diagram after it's built (docs/plans/code-diagrams.md ›
// The small agent, Overlays): a model's choice of nodes and group names,
// checked against the diagram so it can only take away, never add; and
// product knowledge's counts laid over files and folders. Both pure.

import type { CodeIssues } from '../knowledge/api';
import type { DiagramGroup, DiagramModel, DiagramNode } from './diagram';

/**
 * What a model (the Built-in one or Claude) may say about a diagram: which
 * of its nodes to keep, and names for groups of them. The tool's schema
 * holds it to this shape; `applyChoice` holds it to the diagram.
 */
export interface DiagramChoice {
  /** Ids of the diagram's nodes to keep; all when left out. */
  keep?: string[];
  /** Groups to draw, each a name and the ids of the nodes in it. */
  groups?: { name: string; ids: string[] }[];
}

export const MAX_CHOICE_GROUPS = 12;
const MAX_GROUP_NAME = 40;

/**
 * The diagram with a choice applied: only nodes it has, the edges among
 * those kept, groups named over kept nodes. Ids it doesn't have are
 * returned in `ignored`, never drawn; nothing is added.
 */
export function applyChoice(
  model: DiagramModel,
  choice: DiagramChoice,
): { model: DiagramModel; ignored: string[] } {
  const known = new Set(model.nodes.map((node) => node.id));
  const ignored = new Set<string>();
  const valid = (ids: readonly string[]) =>
    ids.filter((id) => {
      if (known.has(id)) return true;
      ignored.add(id);
      return false;
    });
  const asked = choice.keep ? new Set(valid(choice.keep)) : null;
  // Keeping nothing it knows draws the whole diagram rather than nothing.
  const keep = asked && asked.size > 0 ? asked : known;
  const named = new Map<string, string>();
  const groups: DiagramGroup[] = [];
  for (const [i, group] of (choice.groups ?? [])
    .slice(0, MAX_CHOICE_GROUPS)
    .entries()) {
    const name = group.name.trim().slice(0, MAX_GROUP_NAME);
    const ids = valid(group.ids).filter((id) => keep.has(id) && !named.has(id));
    if (!name || !ids.length) continue;
    const id = `named:${i + 1}`;
    groups.push({ id, label: name });
    for (const node of ids) named.set(node, id);
  }
  const nodes: DiagramNode[] = model.nodes
    .filter((node) => keep.has(node.id))
    .map((node) => {
      const group = named.get(node.id);
      if (group) return { ...node, group };
      // Named groups replace the diagram's own: the rest stand alone.
      if (groups.length) {
        const { group: _, ...rest } = node;
        return rest;
      }
      return node;
    });
  const edges = model.edges.filter(
    (edge) => keep.has(edge.from) && keep.has(edge.to),
  );
  const ownGroups = groups.length
    ? []
    : model.groups.filter((group) => groupInUse(group.id, model.groups, nodes));
  const notes = [...model.notes];
  if (keep !== known)
    notes.push(
      `${known.size - keep.size} of ${known.size} nodes left out by choice.`,
    );
  return {
    model: { ...model, nodes, edges, groups: [...ownGroups, ...groups], notes },
    ignored: [...ignored].sort(),
  };
}

function groupInUse(
  id: string,
  groups: DiagramGroup[],
  nodes: DiagramNode[],
): boolean {
  const parents = new Map(groups.map((group) => [group.id, group.parent]));
  return nodes.some((node) => {
    let at = node.group;
    while (at) {
      if (at === id) return true;
      at = parents.get(at);
    }
    return false;
  });
}

/** How far back a commit counts as recent for the overlay. */
export const RECENT_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/** A file's or folder's overlay from what changed it. */
export function overlayOf(
  history: CodeIssues,
  now: number,
): NonNullable<DiagramNode['overlay']> {
  const since = now - RECENT_DAYS * DAY;
  return {
    issues: history.issues.length,
    commits: history.commits.filter((commit) => commit.at >= since).length,
    keys: history.issues.slice(0, 3).map(({ issue }) => issue.key),
  };
}

/** The model with overlays laid on the nodes they were read for. */
export function applyOverlays(
  model: DiagramModel,
  overlays: ReadonlyMap<string, NonNullable<DiagramNode['overlay']>>,
): DiagramModel {
  if (!overlays.size) return model;
  return {
    ...model,
    nodes: model.nodes.map((node) => {
      const overlay = overlays.get(node.id);
      return overlay ? { ...node, overlay } : node;
    }),
  };
}

/**
 * The diagram as a few lines a small model reads before choosing: each
 * node's id and label, so it can name ids back.
 */
export function diagramOutline(model: DiagramModel, max = 60): string {
  const lines = model.nodes
    .slice(0, max)
    .map(
      (node) =>
        `- ${node.id}: ${node.label}${node.detail?.length ? ` (${node.detail.join(', ')})` : ''}`,
    );
  if (model.nodes.length > max)
    lines.push(`- … ${model.nodes.length - max} more`);
  return lines.join('\n');
}
