// A diagram model as Mermaid text (docs/plans/code-diagrams.md › Output),
// for pasting into Jira, Confluence or GitHub, and what MCP's code_diagram
// returns. Pure and deterministic: ids are the model's order (`n1`, `g1`),
// so the same model writes the same text.

import {
  DIAGRAM_KINDS,
  normalizeSpec,
  type DiagramEdge,
  type DiagramModel,
  type DiagramNode,
  type DiagramSpec,
} from './diagram';

/** Text Mermaid shows as written inside `"…"`. */
function quote(text: string): string {
  return text
    .replace(/&/g, '#amp;')
    .replace(/"/g, '#quot;')
    .replace(/</g, '#lt;')
    .replace(/>/g, '#gt;')
    .replace(/\|/g, '#124;')
    .replace(/[\r\n]+/g, ' ');
}

/** A sequence participant's or message's text: no line breaks, `;` or `#`. */
function plain(text: string): string {
  return text
    .replace(/[;#\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Overlay counts as a line under a node's label. */
export function overlayLine(node: DiagramNode): string | null {
  const overlay = node.overlay;
  if (!overlay || (!overlay.issues && !overlay.commits)) return null;
  const parts = [
    ...(overlay.issues
      ? [`${overlay.issues} issue${overlay.issues === 1 ? '' : 's'}`]
      : []),
    ...(overlay.commits
      ? [`${overlay.commits} recent commit${overlay.commits === 1 ? '' : 's'}`]
      : []),
  ];
  return parts.join(' · ');
}

function nodeText(node: DiagramNode): string {
  const lines = [quote(node.label), ...(node.detail ?? []).map(quote)];
  const overlay = overlayLine(node);
  if (overlay) lines.push(quote(overlay));
  return lines
    .map((line, i) => (i === 0 ? line : `<small>${line}</small>`))
    .join('<br/>');
}

function shape(node: DiagramNode, id: string, text: string): string {
  switch (node.kind) {
    case 'route':
      return `${id}(["${text}"])`;
    case 'service':
      return `${id}[["${text}"]]`;
    case 'host':
      return `${id}[("${text}")]`;
    case 'command':
      return `${id}{{"${text}"}}`;
    default:
      return `${id}["${text}"]`;
  }
}

function arrow(edge: DiagramEdge, label: string | undefined): string {
  // Found only by a name: dashed, as it may be wrong.
  const line =
    edge.method === 'name-match'
      ? '-.->'
      : edge.kind === 'requests'
        ? '==>'
        : '-->';
  return label ? `${line}|"${quote(label)}"|` : line;
}

function flowchart(model: DiagramModel): string[] {
  const ids = new Map(model.nodes.map((node, i) => [node.id, `n${i + 1}`]));
  const groupIds = new Map(
    model.groups.map((group, i) => [group.id, `g${i + 1}`]),
  );
  const lines = [
    `flowchart ${model.spec.kind === 'services' || model.spec.kind === 'routes' ? 'LR' : 'TB'}`,
  ];
  const children = new Map<string | undefined, string[]>();
  for (const group of model.groups) {
    const parent =
      group.parent && groupIds.has(group.parent) ? group.parent : undefined;
    children.set(parent, [...(children.get(parent) ?? []), group.id]);
  }
  const nodesIn = new Map<string | undefined, DiagramNode[]>();
  for (const node of model.nodes) {
    const group =
      node.group && groupIds.has(node.group) ? node.group : undefined;
    nodesIn.set(group, [...(nodesIn.get(group) ?? []), node]);
  }
  const write = (group: string | undefined, indent: string) => {
    for (const node of nodesIn.get(group) ?? [])
      lines.push(indent + shape(node, ids.get(node.id)!, nodeText(node)));
    for (const child of children.get(group) ?? []) {
      const label = model.groups.find((one) => one.id === child)?.label ?? '';
      lines.push(`${indent}subgraph ${groupIds.get(child)}["${quote(label)}"]`);
      write(child, `${indent}  `);
      lines.push(`${indent}end`);
    }
  };
  write(undefined, '  ');
  for (const edge of model.edges) {
    const from = ids.get(edge.from);
    const to = ids.get(edge.to);
    if (!from || !to) continue;
    lines.push(`  ${from} ${arrow(edge, edge.label)} ${to}`);
  }
  const focused = model.nodes
    .filter((node) => node.focus)
    .map((node) => ids.get(node.id)!);
  if (focused.length) {
    lines.push('  classDef focus stroke-width:3px');
    lines.push(`  class ${focused.join(',')} focus`);
  }
  return lines;
}

function sequence(model: DiagramModel): string[] {
  const ids = new Map(model.nodes.map((node, i) => [node.id, `p${i + 1}`]));
  const lines = ['sequenceDiagram'];
  // Participants in the order they first take part, boxed by repository.
  const byGroup = new Map<string | undefined, DiagramNode[]>();
  for (const node of model.nodes)
    byGroup.set(node.group, [...(byGroup.get(node.group) ?? []), node]);
  const declare = (node: DiagramNode, indent: string) =>
    lines.push(
      `${indent}${node.kind === 'actor' ? 'actor' : 'participant'} ${ids.get(node.id)} as ${plain(node.label)}`,
    );
  for (const node of byGroup.get(undefined) ?? []) declare(node, '  ');
  for (const group of model.groups) {
    const members = byGroup.get(group.id) ?? [];
    if (!members.length) continue;
    lines.push(`  box ${plain(group.label)}`);
    for (const node of members) declare(node, '    ');
    lines.push('  end');
  }
  for (const edge of model.edges) {
    const from = ids.get(edge.from);
    const to = ids.get(edge.to);
    if (!from || !to) continue;
    // HTTP and commands leave the process: async arrows.
    const line = edge.kind === 'calls' ? '->>' : '-)';
    lines.push(`  ${from}${line}${to}: ${plain(edge.label ?? edge.kind)}`);
  }
  return lines;
}

/** The model as Mermaid: a flowchart, or a sequence diagram. */
export function toMermaid(model: DiagramModel): string {
  const head = `%% ${model.title}: generated by Relay from the code index`;
  const spec = `${SPEC_LINE}${JSON.stringify(model.spec)}`;
  const body = model.layout === 'sequence' ? sequence(model) : flowchart(model);
  return [head, spec, ...body].join('\n');
}

/** The comment that carries a diagram's spec, so Relay can draw it again. */
const SPEC_LINE = '%% relay-diagram ';

/**
 * The spec of a diagram Relay wrote as Mermaid (its `%% relay-diagram`
 * line), so a chat can open it as a page; null for any other Mermaid.
 */
export function diagramSpecInMermaid(text: string): DiagramSpec | null {
  const line = text
    .split('\n')
    .find((one) => one.trimStart().startsWith(SPEC_LINE));
  if (!line) return null;
  try {
    const value: unknown = JSON.parse(line.trimStart().slice(SPEC_LINE.length));
    if (
      !value ||
      typeof value !== 'object' ||
      !DIAGRAM_KINDS.includes((value as DiagramSpec).kind)
    )
      return null;
    const spec = value as DiagramSpec;
    return normalizeSpec({
      kind: spec.kind,
      ...(typeof spec.root === 'string' ? { root: spec.root } : {}),
      ...(typeof spec.depth === 'number' ? { depth: spec.depth } : {}),
    });
  } catch {
    return null;
  }
}
