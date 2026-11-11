// Diagrams from the code index (docs/plans/code-diagrams.md): a diagram is
// a view spec, pure data (`DiagramSpec`: its kind, root, depth, edges,
// filters, overlays), and `buildDiagram` turns a spec and the code graph
// into a diagram model (nodes, edges, groups) deterministically: the same
// spec over the same index draws the same picture, in Relay, as Mermaid
// (diagram-mermaid.ts) and through MCP. Nothing is guessed: every node is a
// node of the graph (or a folder, service or host made of them), every
// edge one or more of its edges.

import { steps, type GraphSource } from './graph';
import { signatureTypes } from './signatures';
import type {
  CodeEdge,
  CodeGraph,
  CodeNode,
  EdgeKind,
  EdgeMethod,
  NodeKind,
} from './types';

// ── The spec ───────────────────────────────────────────────────────────

export const DIAGRAM_KINDS = [
  'modules',
  'routes',
  'sequence',
  'services',
  'epic',
  'topic',
] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];

export const DIAGRAM_OVERLAYS = ['issues', 'commits'] as const;
/** Product knowledge laid over a diagram's files and folders. */
export type DiagramOverlay = (typeof DIAGRAM_OVERLAYS)[number];

/** What a diagram shows: pure data, kept as a page id and passed by MCP. */
export interface DiagramSpec {
  kind: DiagramKind;
  /**
   * Where it starts. `modules`: a repository (`shop`) or a folder
   * (`shop/src/orders`), every repository when left out; `routes`: a
   * repository, all when left out; `sequence`: a route (`GET /api/orders/:id`,
   * a route id) or a symbol; `services`: none; `epic`: its key; `topic`:
   * words naming it (`3ds`, `invoice total`).
   */
  root?: string;
  /**
   * `modules`: folder levels below the root shown before they collapse
   * (1-6, default 2); `sequence`: calls followed between parts (1-8,
   * default 4); `epic`: import steps around the changed files (0-2,
   * default 1).
   */
  depth?: number;
  /** `modules` and `epic`: what joins two parts (default `imports`). */
  edges?: EdgeKind[];
  /** Only edges found these ways (`exact`, `resolved`, `name-match`). */
  methods?: EdgeMethod[];
  /** `routes` and `services`: only these repositories. */
  repos?: string[];
  /** Files under these `repo/path` prefixes are left out (tests, generated code). */
  exclude?: string[];
  /** Product knowledge on files and folders: issues that changed them, recent commits. */
  overlays?: DiagramOverlay[];
}

export const DIAGRAM_TITLES: Record<DiagramKind, string> = {
  modules: 'Module map',
  routes: 'Route catalogue',
  sequence: 'Sequence',
  services: 'Services',
  epic: 'Epic diagram',
  topic: 'Code about',
};

const DEPTHS: Record<
  DiagramKind,
  { min: number; max: number; default: number }
> = {
  modules: { min: 1, max: 6, default: 2 },
  routes: { min: 1, max: 1, default: 1 },
  sequence: { min: 1, max: 8, default: 4 },
  services: { min: 1, max: 1, default: 1 },
  epic: { min: 0, max: 2, default: 1 },
  topic: { min: 0, max: 2, default: 1 },
};

/** The depth a spec draws at, within its kind's range. */
export function diagramDepth(spec: DiagramSpec): number {
  const range = DEPTHS[spec.kind];
  const asked = spec.depth ?? range.default;
  return Math.max(range.min, Math.min(range.max, Math.round(asked)));
}

/** Whether a deeper or shallower spec draws anything different. */
export function depthRange(kind: DiagramKind) {
  return DEPTHS[kind];
}

const sortedUnique = <T extends string>(values: readonly T[] | undefined) =>
  values && values.length ? [...new Set(values)].sort() : undefined;

/**
 * A spec in its one written form: fields in a fixed order, lists sorted
 * and unique, nothing empty; so two specs that draw the same are equal.
 */
export function normalizeSpec(spec: DiagramSpec): DiagramSpec {
  const root = spec.root?.trim();
  const out: DiagramSpec = { kind: spec.kind };
  if (root) out.root = root;
  if (spec.depth !== undefined && DEPTHS[spec.kind].max > 1)
    out.depth = diagramDepth(spec);
  const edges = sortedUnique(spec.edges);
  if (edges) out.edges = edges;
  const methods = sortedUnique(spec.methods);
  if (methods) out.methods = methods;
  const repos = sortedUnique(spec.repos);
  if (repos) out.repos = repos;
  const exclude = sortedUnique(
    spec.exclude?.map((one) => one.trim()).filter(Boolean),
  );
  if (exclude) out.exclude = exclude;
  const overlays = sortedUnique(spec.overlays);
  if (overlays) out.overlays = overlays;
  return out;
}

/** A diagram's page id prefix: `diagram:{"kind":"modules","root":"shop"}`. */
export const DIAGRAM_PAGE = 'diagram:';

export const diagramPage = (spec: DiagramSpec) =>
  DIAGRAM_PAGE + JSON.stringify(normalizeSpec(spec));

const isKind = (value: unknown): value is DiagramKind =>
  typeof value === 'string' &&
  (DIAGRAM_KINDS as readonly string[]).includes(value);

/** The spec a page id holds; null for any other page, or one that doesn't parse. */
export function specOfPage(page: string): DiagramSpec | null {
  if (!page.startsWith(DIAGRAM_PAGE)) return null;
  try {
    const value = JSON.parse(
      page.slice(DIAGRAM_PAGE.length),
    ) as Partial<DiagramSpec>;
    if (!value || !isKind(value.kind)) return null;
    return normalizeSpec(value as DiagramSpec);
  } catch {
    return null;
  }
}

/** A short name for a spec: `Module map · shop/src`, `Sequence · GET /orders/:id`. */
export function diagramTitle(spec: DiagramSpec): string {
  const title = DIAGRAM_TITLES[spec.kind];
  return spec.root ? `${title} · ${spec.root}` : title;
}

// ── The model ──────────────────────────────────────────────────────────

export type DiagramNodeKind =
  | 'module'
  | 'file'
  | 'symbol'
  | 'route'
  | 'endpoint'
  | 'command'
  | 'service'
  | 'host'
  | 'actor';

export interface DiagramNode {
  /** Stable: a code node's id, or `module:shop/src/orders`, `service:shop`, `host:api.stripe.com`. */
  id: string;
  kind: DiagramNodeKind;
  label: string;
  /** Lines under the label: a handler and its types, `12 files`. */
  detail?: string[];
  /** The group it's drawn in. */
  group?: string;
  /** Where a click opens it: a file, or a folder (`path` ending in `/`). */
  open?: { repo: string; path: string; line?: number };
  /** What the diagram is about: an epic's changed files, a sequence's root. */
  focus?: true;
  /** Product knowledge on it (overlays). */
  overlay?: { issues: number; commits: number; keys: string[] };
}

export interface DiagramEdge {
  from: string;
  to: string;
  kind: EdgeKind;
  /** The surest way any of its edges was found. */
  method: EdgeMethod;
  /** How many graph edges it stands for. */
  weight: number;
  label?: string;
  /** A sequence's step, from 1. */
  order?: number;
}

export interface DiagramGroup {
  id: string;
  label: string;
  /** The group it sits in (a folder's parent folder). */
  parent?: string;
}

export interface DiagramModel {
  spec: DiagramSpec;
  title: string;
  /** `flow`: boxes and arrows; `sequence`: parts across, steps down. */
  layout: 'flow' | 'sequence';
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  groups: DiagramGroup[];
  /** What the diagram couldn't show, in words. */
  notes: string[];
}

// ── The source ─────────────────────────────────────────────────────────

/** What diagrams read: the graph's walk, and every node of a kind. */
export interface DiagramSource extends GraphSource {
  nodesOfKind(kind: NodeKind, repo?: string): CodeNode[];
}

/** A graph held in memory as a diagram source (tests, a graph an MCP client sent). */
export function memoryDiagramSource(graph: CodeGraph): DiagramSource {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const outs = new Map<string, CodeEdge[]>();
  const ins = new Map<string, CodeEdge[]>();
  for (const edge of graph.edges) {
    outs.set(edge.from, [...(outs.get(edge.from) ?? []), edge]);
    ins.set(edge.to, [...(ins.get(edge.to) ?? []), edge]);
  }
  return {
    node: (id) => nodes.get(id),
    out: (id) => outs.get(id) ?? [],
    in: (id) => ins.get(id) ?? [],
    nodesOfKind: (kind, repo) =>
      graph.nodes
        .filter((node) => node.kind === kind && (!repo || node.repo === repo))
        .sort((a, b) => compare(a.id, b.id)),
  };
}

/** A file product knowledge says an epic's commits changed. */
export interface FocusFile {
  repo: string;
  path: string;
  commits: number;
  issues: number;
}

export interface DiagramInput {
  /** The node a `sequence` starts at, found by the caller (it searches names). */
  root?: CodeNode;
  /** `epic`: the files its commits changed. */
  focus?: FocusFile[];
  /** `topic`: the functions and methods its words name (`topicSeeds`). */
  seeds?: CodeNode[];
  /** Said over the diagram: why it isn't the kind asked for. */
  note?: string;
  /**
   * `topic`: whether a name only one symbol in the index has; a call found
   * by name alone is drawn only to such a one (`setStatus` is many things).
   */
  uniqueName?: (name: string) => boolean;
}

/** Most nodes a flow diagram draws; the rest are counted in its notes. */
export const MAX_DIAGRAM_NODES = 120;
/** Most steps a sequence draws. */
export const MAX_SEQUENCE_STEPS = 60;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const STRENGTH: Record<EdgeMethod, number> = {
  'name-match': 0,
  resolved: 1,
  exact: 2,
};
const surer = (a: EdgeMethod, b: EdgeMethod) =>
  STRENGTH[a] >= STRENGTH[b] ? a : b;

/** Edges merged by their ends and kind, counting how many each stands for. */
function edgeBag() {
  const edges = new Map<string, DiagramEdge & { labels: string[] }>();
  return {
    add(
      from: string,
      to: string,
      kind: EdgeKind,
      method: EdgeMethod,
      label?: string,
    ) {
      if (from === to) return;
      const key = `${from}\n${to}\n${kind}`;
      const had = edges.get(key);
      if (had) {
        had.weight++;
        had.method = surer(had.method, method);
        if (label && !had.labels.includes(label)) had.labels.push(label);
      } else
        edges.set(key, {
          from,
          to,
          kind,
          method,
          weight: 1,
          labels: label ? [label] : [],
        });
    },
    list(
      labelOf?: (labels: string[], weight: number) => string | undefined,
    ): DiagramEdge[] {
      return [...edges.values()]
        .sort(
          (a, b) =>
            compare(a.from, b.from) ||
            compare(a.to, b.to) ||
            compare(a.kind, b.kind),
        )
        .map(({ labels, ...edge }) => {
          const label = labelOf?.(labels, edge.weight);
          return label ? { ...edge, label } : edge;
        });
    },
  };
}

const keepMethod = (spec: DiagramSpec) => (edge: CodeEdge) =>
  !spec.methods || spec.methods.includes(edge.method);

const excluded = (spec: DiagramSpec, node: { repo?: string; path?: string }) =>
  !!spec.exclude &&
  !!node.repo &&
  node.path !== undefined &&
  spec.exclude.some((prefix) => `${node.repo}/${node.path}`.startsWith(prefix));

const dirname = (path: string) =>
  path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** `shop/src/orders` → repo `shop`, folder `src/orders`; `shop` → the repository. */
export function splitRoot(root: string | undefined): {
  repo?: string;
  folder: string;
} {
  const text = (root ?? '').trim().replace(/\/+$/, '');
  if (!text) return { folder: '' };
  const slash = text.indexOf('/');
  return slash < 0
    ? { repo: text, folder: '' }
    : { repo: text.slice(0, slash), folder: text.slice(slash + 1) };
}

/** The symbols a file holds, members of its classes too. */
function symbolsOf(source: GraphSource, fileId: string): string[] {
  const found: string[] = [];
  let frontier = [fileId];
  for (let level = 0; level < 3 && frontier.length; level++) {
    const next: string[] = [];
    for (const id of frontier)
      for (const { other } of steps(source, id, { kinds: ['contains'] })) {
        found.push(other);
        next.push(other);
      }
    frontier = next;
  }
  return found;
}

/**
 * The edges that join two files, by their files: imports as they are,
 * calls (and requests, runs) from a symbol of one to a symbol of another.
 */
function fileLinks(
  source: GraphSource,
  spec: DiagramSpec,
  fileId: string,
  kinds: readonly EdgeKind[],
): { to: CodeNode; edge: CodeEdge }[] {
  const keep = keepMethod(spec);
  const out: { to: CodeNode; edge: CodeEdge }[] = [];
  if (kinds.includes('imports'))
    for (const { edge, other } of steps(source, fileId, {
      kinds: ['imports'],
    })) {
      const to = source.node(other);
      if (to && keep(edge)) out.push({ to, edge });
    }
  const symbolKinds = kinds.filter(
    (kind) => kind !== 'imports' && kind !== 'contains',
  );
  if (symbolKinds.length)
    for (const symbol of symbolsOf(source, fileId))
      for (const { edge, other } of steps(source, symbol, {
        kinds: symbolKinds,
      })) {
        const to = source.node(other);
        if (!to || !keep(edge) || !to.repo || !to.path) continue;
        const file = source.node(`${to.repo}/${to.path}`);
        if (file) out.push({ to: file, edge });
      }
  return out;
}

const fileOpen = (node: CodeNode) =>
  node.repo && node.path
    ? {
        open: {
          repo: node.repo,
          path: node.path,
          ...(node.line ? { line: node.line } : {}),
        },
      }
    : {};

/** Keeps the nodes most edges touch, at most `max`; the rest are counted. */
function capNodes(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  max: number,
  notes: string[],
  keepFirst: (node: DiagramNode) => boolean = () => false,
): { nodes: DiagramNode[]; edges: DiagramEdge[] } {
  if (nodes.length <= max) return { nodes, edges };
  const degree = new Map<string, number>();
  for (const edge of edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + edge.weight);
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + edge.weight);
  }
  const ranked = [...nodes].sort(
    (a, b) =>
      Number(keepFirst(b)) - Number(keepFirst(a)) ||
      (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) ||
      compare(a.id, b.id),
  );
  const kept = new Set(ranked.slice(0, max).map((node) => node.id));
  notes.push(
    `${nodes.length - max} more left out; the ${max} with the most links are drawn.`,
  );
  return {
    nodes: nodes.filter((node) => kept.has(node.id)),
    edges: edges.filter((edge) => kept.has(edge.from) && kept.has(edge.to)),
  };
}

const countLabel = (_labels: string[], weight: number) =>
  weight > 1 ? String(weight) : undefined;

// ── Module map ─────────────────────────────────────────────────────────

function modulesDiagram(
  source: DiagramSource,
  spec: DiagramSpec,
): Omit<DiagramModel, 'spec' | 'title'> {
  const { repo, folder } = splitRoot(spec.root);
  const depth = diagramDepth(spec);
  const prefix = folder ? `${folder}/` : '';
  const notes: string[] = [];
  const files = source
    .nodesOfKind('file', repo)
    .filter(
      (file) =>
        file.repo &&
        file.path !== undefined &&
        (file.path === folder || file.path.startsWith(prefix)) &&
        !excluded(spec, file),
    );
  if (!files.length)
    return {
      layout: 'flow',
      nodes: [],
      edges: [],
      groups: [],
      notes: [
        spec.root
          ? `No indexed files under ${spec.root}.`
          : 'No indexed files.',
      ],
    };
  // A file's module: its folder, cut `depth` levels below the root.
  const moduleOf = (file: CodeNode) => {
    const relative = file.path!.slice(prefix.length);
    const folders = dirname(relative)
      .split('/')
      .filter(Boolean)
      .slice(0, depth);
    const path = prefix + folders.join('/');
    return { repo: file.repo!, path: path.replace(/\/$/, '') };
  };
  const nodes = new Map<string, DiagramNode & { files: number }>();
  const groups = new Map<string, DiagramGroup>();
  const moduleOfFile = new Map<string, string>();
  const many = !repo && new Set(files.map((file) => file.repo)).size > 1;
  const groupFor = (repoName: string, path: string): string | undefined => {
    // A folder's layer is its parent folder below the root; a top folder
    // sits in its repository when there are several.
    const relative = path.slice(prefix.length);
    const parent = relative.includes('/') ? prefix + dirname(relative) : null;
    if (parent) {
      const id = `group:${repoName}/${parent}`;
      if (!groups.has(id)) {
        const up = groupFor(repoName, parent);
        groups.set(id, {
          id,
          label: basename(parent),
          ...(up ? { parent: up } : {}),
        });
      }
      return id;
    }
    if (!many) return undefined;
    const id = `group:${repoName}`;
    if (!groups.has(id)) groups.set(id, { id, label: repoName });
    return id;
  };
  for (const file of files) {
    const module = moduleOf(file);
    const id = `module:${module.repo}/${module.path}`.replace(/\/$/, '');
    moduleOfFile.set(file.id, id);
    const had = nodes.get(id);
    if (had) {
      had.files++;
      continue;
    }
    const group =
      module.path === folder ? undefined : groupFor(module.repo, module.path);
    nodes.set(id, {
      id,
      kind: 'module',
      label: module.path ? basename(module.path) : module.repo,
      ...(group ? { group } : many ? { group: groupFor(module.repo, '') } : {}),
      ...(module.path
        ? { open: { repo: module.repo, path: `${module.path}/` } }
        : {}),
      files: 1,
    });
  }
  const bag = edgeBag();
  let leaving = 0;
  const kinds = spec.edges?.length ? spec.edges : (['imports'] as EdgeKind[]);
  for (const file of files) {
    const from = moduleOfFile.get(file.id)!;
    for (const { to, edge } of fileLinks(source, spec, file.id, kinds)) {
      const target = moduleOfFile.get(to.id);
      if (!target) {
        leaving++;
        continue;
      }
      bag.add(from, target, edge.kind, edge.method);
    }
  }
  if (leaving)
    notes.push(
      `${leaving} link${leaving === 1 ? '' : 's'} to files outside ${spec.root ?? 'the index'} not drawn.`,
    );
  const drawn = [...nodes.values()]
    .sort((a, b) => compare(a.id, b.id))
    .map(({ files: count, ...node }) => {
      // A folder's own files sit in its layer, beside its subfolders.
      const own = `group:${node.id.slice('module:'.length)}`;
      return {
        ...node,
        ...(groups.has(own) ? { group: own } : {}),
        detail: [`${count} file${count === 1 ? '' : 's'}`],
      };
    });
  const capped = capNodes(
    drawn,
    bag.list(countLabel),
    MAX_DIAGRAM_NODES,
    notes,
  );
  return {
    layout: 'flow',
    ...capped,
    groups: usedGroups(groups, capped.nodes),
    notes,
  };
}

/** The groups some drawn node sits in, with the groups they sit in. */
function usedGroups(
  groups: Map<string, DiagramGroup>,
  nodes: DiagramNode[],
): DiagramGroup[] {
  const used = new Set<string>();
  const mark = (id: string | undefined) => {
    while (id && !used.has(id)) {
      used.add(id);
      id = groups.get(id)?.parent;
    }
  };
  for (const node of nodes) mark(node.group);
  return [...groups.values()]
    .filter((group) => used.has(group.id))
    .sort((a, b) => compare(a.id, b.id));
}

// ── Route catalogue ────────────────────────────────────────────────────

const handlerOf = (source: GraphSource, id: string) =>
  steps(source, id, { kinds: ['handles'] })
    .map(({ other }) => source.node(other))
    .find((node): node is CodeNode => !!node);

/** `OrdersController.find` → `OrdersController`; a function has no class. */
const classOf = (node: CodeNode) =>
  node.kind === 'symbol' && node.label.includes('.')
    ? node.label.slice(0, node.label.lastIndexOf('.'))
    : null;

function routesDiagram(
  source: DiagramSource,
  spec: DiagramSpec,
): Omit<DiagramModel, 'spec' | 'title'> {
  const { repo } = splitRoot(spec.root);
  const keep = keepMethod(spec);
  const routes = source
    .nodesOfKind('route', repo)
    .filter(
      (route) => !spec.repos || (route.repo && spec.repos.includes(route.repo)),
    );
  const nodes: DiagramNode[] = [];
  const groups = new Map<string, DiagramGroup>();
  const bag = edgeBag();
  const callers = new Map<string, DiagramNode>();
  const repoGroup = (name: string) => {
    const id = `group:${name}`;
    if (!groups.has(id)) groups.set(id, { id, label: name });
    return id;
  };
  for (const route of routes) {
    if (excluded(spec, route)) continue;
    const handler = handlerOf(source, route.id);
    const types = signatureTypes(handler?.signature);
    const owner = handler && classOf(handler);
    let group = route.repo ? repoGroup(route.repo) : undefined;
    if (owner && route.repo) {
      const id = `group:${route.repo}#${owner}`;
      if (!groups.has(id)) groups.set(id, { id, label: owner, parent: group });
      group = id;
    }
    nodes.push({
      id: route.id,
      kind: 'route',
      label: route.label,
      detail: [
        ...(handler ? [handler.label] : ['no handler found']),
        ...(types.request ? [`body ${types.request}`] : []),
        ...(types.response ? [`→ ${types.response}`] : []),
      ],
      ...(group ? { group } : {}),
      ...fileOpen(handler ?? route),
    });
    for (const edge of source.in(route.id)) {
      if (edge.kind !== 'requests' || !keep(edge)) continue;
      const caller = source.node(edge.from);
      if (!caller || excluded(spec, caller)) continue;
      if (!callers.has(caller.id))
        callers.set(caller.id, {
          id: caller.id,
          kind: 'symbol',
          label: caller.label,
          ...(caller.repo ? { group: repoGroup(caller.repo) } : {}),
          ...fileOpen(caller),
        });
      bag.add(caller.id, route.id, 'requests', edge.method);
    }
  }
  const notes = routes.length ? [] : ['No routes in the index.'];
  const all = [
    ...nodes,
    ...[...callers.values()].sort((a, b) => compare(a.id, b.id)),
  ];
  const capped = capNodes(
    all,
    bag.list(),
    MAX_DIAGRAM_NODES,
    notes,
    (node) => node.kind === 'route',
  );
  return {
    layout: 'flow',
    ...capped,
    groups: usedGroups(groups, capped.nodes),
    notes,
  };
}

// ── Sequence ───────────────────────────────────────────────────────────

/** Who a step happens in: a class, a file's functions, a service, a host. */
function partOf(node: CodeNode): DiagramNode {
  if (node.kind === 'route')
    return {
      id: `service:${node.repo}`,
      kind: 'service',
      label: node.repo ?? 'service',
      ...(node.repo ? { group: `group:${node.repo}` } : {}),
    };
  if (node.kind === 'endpoint') {
    const host = hostOf(node.label);
    return { id: `host:${host}`, kind: 'host', label: host };
  }
  if (node.kind === 'command')
    return { id: node.id, kind: 'command', label: node.label };
  const owner = classOf(node);
  const file = `${node.repo}/${node.path}`;
  return {
    id: owner ? `${file}#${owner}` : file,
    kind: owner ? 'symbol' : 'file',
    label: owner ?? basename(node.path ?? node.label),
    ...(node.repo ? { group: `group:${node.repo}` } : {}),
    ...(node.repo && node.path
      ? {
          open: {
            repo: node.repo,
            path: node.path,
            ...(node.line ? { line: node.line } : {}),
          },
        }
      : {}),
  };
}

/** `GET https://api.stripe.com/v1/x` → `api.stripe.com`; a path alone → `external`. */
export function hostOf(label: string): string {
  const url = label.replace(/^[A-Z]+\s+/, '');
  const match = /^[a-z]+:\/\/([^/\s]+)/i.exec(url);
  return match ? match[1] : 'external';
}

const methodName = (node: CodeNode) => `${node.label.split('.').pop()}()`;

function sequenceDiagram(
  source: DiagramSource,
  spec: DiagramSpec,
  rootNode: CodeNode | undefined,
): Omit<DiagramModel, 'spec' | 'title'> {
  const empty = (note: string) => ({
    layout: 'sequence' as const,
    nodes: [],
    edges: [],
    groups: [],
    notes: [note],
  });
  if (!rootNode)
    return empty(
      spec.root
        ? `Nothing in the code index is named ${spec.root}.`
        : 'A sequence starts at a route or a symbol.',
    );
  const keep = keepMethod(spec);
  const depth = diagramDepth(spec);
  const parts = new Map<string, DiagramNode>();
  const groups = new Map<string, DiagramGroup>();
  const edges: DiagramEdge[] = [];
  const notes: string[] = [];
  let cut = 0;
  const part = (node: DiagramNode) => {
    if (!parts.has(node.id)) parts.set(node.id, node);
    if (node.group && !groups.has(node.group))
      groups.set(node.group, {
        id: node.group,
        label: node.group.slice('group:'.length),
      });
    return node.id;
  };
  const step = (
    from: string,
    to: string,
    kind: EdgeKind,
    method: EdgeMethod,
    label: string,
  ) => {
    if (edges.length >= MAX_SEQUENCE_STEPS) {
      cut++;
      return;
    }
    edges.push({
      from,
      to,
      kind,
      method,
      weight: 1,
      label,
      order: edges.length + 1,
    });
  };
  /** An interface's method stands for the methods registered for it (DI, bases). */
  const implementations = (id: string): { id: string; via?: CodeNode }[] => {
    const impls = steps(source, id, { kinds: ['implements'] })
      .filter(({ edge }) => keep(edge))
      .map(({ other }) => other)
      .sort(compare);
    const node = source.node(id);
    return impls.length && node
      ? impls.map((impl) => ({ id: impl, via: node }))
      : [{ id }];
  };
  const visited = new Set<string>();
  const walk = (id: string, from: string, left: number) => {
    if (left <= 0 || visited.has(id)) return;
    visited.add(id);
    const out = steps(source, id, { kinds: ['calls', 'requests', 'runs'] })
      .filter(({ edge }) => keep(edge))
      .sort(
        (a, b) =>
          (a.edge.at?.line ?? 0) - (b.edge.at?.line ?? 0) ||
          compare(a.other, b.other),
      );
    for (const { edge, other } of out) {
      const target = source.node(other);
      if (!target) continue;
      if (edge.kind === 'calls') {
        for (const impl of implementations(other)) {
          const node = source.node(impl.id);
          if (!node) continue;
          const to = part(partOf(node));
          const crosses = to !== from;
          if (crosses)
            step(
              from,
              to,
              'calls',
              edge.method,
              impl.via
                ? `${methodName(node)} via ${impl.via.label}`
                : methodName(node),
            );
          walk(node.id, to, crosses ? left - 1 : left);
        }
      } else if (target.kind === 'route') {
        // Into another service: on to its handler there.
        const handler = handlerOf(source, target.id);
        const to = part(handler ? partOf(handler) : partOf(target));
        step(from, to, 'requests', edge.method, target.label);
        if (handler) walk(handler.id, to, left - 1);
      } else if (target.kind === 'endpoint') {
        step(from, part(partOf(target)), 'requests', edge.method, target.label);
      } else if (target.kind === 'command') {
        const handler = handlerOf(source, target.id);
        const to = part(handler ? partOf(handler) : partOf(target));
        step(from, to, 'runs', edge.method, target.label);
        if (handler) walk(handler.id, to, left - 1);
      }
    }
  };
  // A route is called by someone; a symbol starts where it is.
  if (rootNode.kind === 'route' || rootNode.kind === 'command') {
    const caller = part({ id: 'actor:caller', kind: 'actor', label: 'Caller' });
    const handler = handlerOf(source, rootNode.id);
    if (!handler) return empty(`No handler found for ${rootNode.label}.`);
    const to = part({ ...partOf(handler), focus: true });
    step(
      caller,
      to,
      rootNode.kind === 'route' ? 'requests' : 'runs',
      'exact',
      rootNode.label,
    );
    walk(handler.id, to, depth);
  } else {
    const start = part({ ...partOf(rootNode), focus: true });
    walk(rootNode.id, start, depth);
    if (!edges.length)
      notes.push(`${rootNode.label} calls nothing indexed outside itself.`);
  }
  if (cut)
    notes.push(
      `${cut} more step${cut === 1 ? '' : 's'} left out; a smaller depth shows the start whole.`,
    );
  const nodes = [...parts.values()];
  return {
    layout: 'sequence',
    nodes,
    edges,
    groups: usedGroups(groups, nodes),
    notes,
  };
}

// ── Services ───────────────────────────────────────────────────────────

function servicesDiagram(
  source: DiagramSource,
  spec: DiagramSpec,
): Omit<DiagramModel, 'spec' | 'title'> {
  const keep = keepMethod(spec);
  const wanted = (repo: string | undefined) =>
    !!repo && (!spec.repos || spec.repos.includes(repo));
  const services = new Map<string, { routes: number; calls: number }>();
  const hosts = new Set<string>();
  const service = (name: string) => {
    if (!services.has(name)) services.set(name, { routes: 0, calls: 0 });
    return services.get(name)!;
  };
  const bag = edgeBag();
  for (const route of source.nodesOfKind('route')) {
    if (!wanted(route.repo)) continue;
    service(route.repo!).routes++;
    for (const edge of source.in(route.id)) {
      if (edge.kind !== 'requests' || !keep(edge)) continue;
      const caller = source.node(edge.from);
      if (!caller?.repo || caller.repo === route.repo || !wanted(caller.repo))
        continue;
      service(caller.repo).calls++;
      bag.add(
        `service:${caller.repo}`,
        `service:${route.repo}`,
        'requests',
        edge.method,
        route.label,
      );
    }
  }
  for (const endpoint of source.nodesOfKind('endpoint')) {
    for (const edge of source.in(endpoint.id)) {
      if (edge.kind !== 'requests' || !keep(edge)) continue;
      const caller = source.node(edge.from);
      if (!wanted(caller?.repo)) continue;
      const host = hostOf(endpoint.label);
      hosts.add(host);
      service(caller!.repo!).calls++;
      bag.add(
        `service:${caller!.repo}`,
        `host:${host}`,
        'requests',
        edge.method,
        endpoint.label,
      );
    }
  }
  const nodes: DiagramNode[] = [
    ...[...services.entries()]
      .sort(([a], [b]) => compare(a, b))
      .map(([name, counts]): DiagramNode => ({
        id: `service:${name}`,
        kind: 'service',
        label: name,
        detail: [`${counts.routes} route${counts.routes === 1 ? '' : 's'}`],
      })),
    ...[...hosts].sort(compare).map((host): DiagramNode => ({
      id: `host:${host}`,
      kind: 'host',
      label: host,
      detail: ['not indexed'],
    })),
  ];
  const labelOf = (labels: string[]) =>
    labels.length > 2
      ? `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`
      : labels.join(', ');
  return {
    layout: 'flow',
    nodes,
    edges: bag.list(labelOf),
    groups: [],
    notes: nodes.length ? [] : ['No routes or HTTP calls in the index.'],
  };
}

// ── An epic's code ─────────────────────────────────────────────────────

function epicDiagram(
  source: DiagramSource,
  spec: DiagramSpec,
  focus: FocusFile[] | undefined,
): Omit<DiagramModel, 'spec' | 'title'> {
  const notes: string[] = [];
  if (!focus?.length)
    return {
      layout: 'flow',
      nodes: [],
      edges: [],
      groups: [],
      notes: [
        `No commit naming ${spec.root ?? 'the epic'} or its issues changed indexed code.`,
      ],
    };
  const depth = diagramDepth(spec);
  const kinds = spec.edges?.length ? spec.edges : (['imports'] as EdgeKind[]);
  const files = new Map<string, CodeNode>();
  const focused = new Map<string, FocusFile>();
  let missing = 0;
  for (const one of [...focus].sort(
    (a, b) =>
      b.commits - a.commits ||
      compare(`${a.repo}/${a.path}`, `${b.repo}/${b.path}`),
  )) {
    const node = source.node(`${one.repo}/${one.path}`);
    if (!node || node.kind !== 'file' || excluded(spec, node)) {
      missing++;
      continue;
    }
    files.set(node.id, node);
    focused.set(node.id, one);
  }
  // Their neighbourhood: what they import and what imports them.
  let frontier = [...files.keys()];
  for (
    let level = 0;
    level < depth && files.size < MAX_DIAGRAM_NODES;
    level++
  ) {
    const next: string[] = [];
    for (const id of frontier) {
      const around = [
        ...fileLinks(source, spec, id, kinds).map(({ to }) => to),
        ...steps(source, id, { direction: 'in', kinds: ['imports'] })
          .filter(({ edge }) => keepMethod(spec)(edge))
          .map(({ other }) => source.node(other))
          .filter((node): node is CodeNode => !!node),
      ].sort((a, b) => compare(a.id, b.id));
      for (const node of around) {
        if (files.has(node.id) || node.kind !== 'file' || excluded(spec, node))
          continue;
        files.set(node.id, node);
        next.push(node.id);
      }
    }
    frontier = next;
  }
  if (missing)
    notes.push(
      `${missing} changed file${missing === 1 ? ' isn’t' : 's aren’t'} in the code index (gone, or not code it reads).`,
    );
  const groups = new Map<string, DiagramGroup>();
  const nodes: DiagramNode[] = [...files.values()]
    .sort((a, b) => compare(a.id, b.id))
    .map((file) => {
      const folder = `${file.repo}/${dirname(file.path ?? '')}`.replace(
        /\/$/,
        '',
      );
      const group = `group:${folder}`;
      if (!groups.has(group)) groups.set(group, { id: group, label: folder });
      const changed = focused.get(file.id);
      return {
        id: file.id,
        kind: 'file' as const,
        label: basename(file.path ?? file.label),
        group,
        ...fileOpen(file),
        ...(changed
          ? {
              focus: true as const,
              detail: [
                `${changed.commits} commit${changed.commits === 1 ? '' : 's'}`,
              ],
            }
          : {}),
      };
    });
  const bag = edgeBag();
  for (const file of files.values())
    for (const { to, edge } of fileLinks(source, spec, file.id, kinds))
      if (files.has(to.id)) bag.add(file.id, to.id, edge.kind, edge.method);
  const capped = capNodes(
    nodes,
    bag.list(countLabel),
    MAX_DIAGRAM_NODES,
    notes,
    (node) => !!node.focus,
  );
  return {
    layout: 'flow',
    ...capped,
    groups: usedGroups(groups, capped.nodes),
    notes,
  };
}

// ── Code about a topic ─────────────────────────────────────────────────

/** Most functions a topic starts from. */
export const MAX_TOPIC_SEEDS = 12;
/** Most nodes a topic draws. */
const MAX_TOPIC_NODES = 60;
const TEST_PATH =
  /(^|\/)(__tests__|__mocks__|mocks?|tests?|e2e)\/|\.(test|spec|stories)\.[jt]sx?$/;

/** Code that does something (a function, method or class), not a type or a test. */
export function isCallable(node: CodeNode): boolean {
  return (
    node.kind === 'symbol' &&
    (node.symbolKind === 'function' ||
      node.symbolKind === 'method' ||
      node.symbolKind === 'class') &&
    !TEST_PATH.test(node.path ?? '')
  );
}

/**
 * The functions a topic's words name: those its most specific word finds
 * (the one with fewest hits, so "3ds handling" starts from `3ds`), the ones
 * the other words find too first, then those that call something; at most
 * `max`. `search` is the index's word search, best first.
 */
export function topicSeeds(
  words: readonly string[],
  search: (query: string, limit: number) => CodeNode[],
  max = MAX_TOPIC_SEEDS,
  calls: (node: CodeNode) => number = () => 0,
): CodeNode[] {
  const found = words
    .map((word) => ({ word, hits: search(word, 80).filter(isCallable) }))
    .filter(({ hits }) => hits.length);
  if (!found.length) return [];
  const [anchor, ...others] = [...found].sort(
    (a, b) => a.hits.length - b.hits.length,
  );
  const also = (node: CodeNode) =>
    others.filter(({ hits }) => hits.some((hit) => hit.id === node.id)).length;
  const seen = new Set<string>();
  return anchor.hits
    .filter((node) => !seen.has(node.id) && !!seen.add(node.id))
    .map((node, rank) => ({ node, rank, also: also(node), calls: calls(node) }))
    .sort(
      (a, b) =>
        b.also - a.also ||
        Number(b.calls > 0) - Number(a.calls > 0) ||
        a.rank - b.rank,
    )
    .slice(0, max)
    .map(({ node }) => node);
}

const TOPIC_EDGES: EdgeKind[] = ['calls', 'requests', 'implements'];

function topicDiagram(
  source: DiagramSource,
  spec: DiagramSpec,
  input: DiagramInput,
): Omit<DiagramModel, 'spec' | 'title'> {
  const notes: string[] = input.note ? [input.note] : [];
  const seeds = (input.seeds ?? []).filter((node) => !excluded(spec, node));
  if (!seeds.length)
    return {
      layout: 'flow',
      nodes: [],
      edges: [],
      groups: [],
      notes: [
        ...notes,
        `No function or method in the code index is named like “${spec.root ?? ''}”. Try other words, or code_search.`,
      ],
    };
  const methods = keepMethod(spec);
  const sure = (edge: CodeEdge) => {
    if (edge.method !== 'name-match' || spec.methods) return true;
    const to = source.node(edge.to);
    const name = to?.kind === 'symbol' ? to.label.split('.').pop() : undefined;
    return !!name && !!input.uniqueName?.(name);
  };
  const keep = (edge: CodeEdge) => methods(edge) && sure(edge);
  const depth = diagramDepth(spec);
  const drawn = new Map<string, CodeNode>(seeds.map((node) => [node.id, node]));
  const seedIds = new Set(drawn.keys());
  let frontier = [...seedIds];
  for (
    let level = 0;
    level < depth && drawn.size < MAX_TOPIC_NODES * 2;
    level++
  ) {
    const next: string[] = [];
    for (const id of frontier)
      for (const { edge, other } of steps(source, id, { kinds: TOPIC_EDGES })) {
        if (!keep(edge) || drawn.has(other)) continue;
        const node = source.node(other);
        if (!node || excluded(spec, node) || TEST_PATH.test(node.path ?? ''))
          continue;
        drawn.set(node.id, node);
        next.push(node.id);
      }
    frontier = next;
  }
  const groups = new Map<string, DiagramGroup>();
  const nodes: DiagramNode[] = [...drawn.values()]
    .sort((a, b) => compare(a.id, b.id))
    .map((node) => {
      const where =
        node.repo && node.path ? `${node.repo}/${node.path}` : undefined;
      const group = where ? `group:${where}` : undefined;
      if (group && !groups.has(group))
        groups.set(group, { id: group, label: where! });
      return {
        id: node.id,
        kind:
          node.kind === 'endpoint'
            ? ('endpoint' as const)
            : ('symbol' as const),
        label:
          node.kind === 'symbol' ? node.label.split('.').pop()! : node.label,
        ...(node.kind === 'symbol' && node.label.includes('.')
          ? { detail: [node.label] }
          : {}),
        ...(group ? { group } : {}),
        ...fileOpen(node),
        ...(seedIds.has(node.id) ? { focus: true as const } : {}),
      };
    });
  const bag = edgeBag();
  for (const node of drawn.values())
    for (const { edge, other } of steps(source, node.id, {
      kinds: TOPIC_EDGES,
    }))
      if (drawn.has(other) && keep(edge))
        bag.add(node.id, other, edge.kind, edge.method);
  const edges = bag.list(countLabel);
  if (!edges.length)
    notes.push(
      depth === 0
        ? 'These don’t call each other; a depth of 1 shows what they call.'
        : 'Nothing these call is in the code index (calls into libraries aren’t).',
    );
  const capped = capNodes(
    nodes,
    edges,
    MAX_TOPIC_NODES,
    notes,
    (node) => !!node.focus,
  );
  return {
    layout: 'flow',
    ...capped,
    groups: usedGroups(groups, capped.nodes),
    notes,
  };
}

type DiagramBody = Omit<DiagramModel, 'spec' | 'title'>;

/** Each kind's drawing. */
const BUILDERS: Record<
  DiagramKind,
  (source: DiagramSource, spec: DiagramSpec, input: DiagramInput) => DiagramBody
> = {
  modules: (source, spec) => modulesDiagram(source, spec),
  routes: (source, spec) => routesDiagram(source, spec),
  sequence: (source, spec, input) => sequenceDiagram(source, spec, input.root),
  services: (source, spec) => servicesDiagram(source, spec),
  epic: (source, spec, input) => epicDiagram(source, spec, input.focus),
  topic: (source, spec, input) => topicDiagram(source, spec, input),
};

/**
 * The diagram a spec draws over the code graph. Deterministic: nodes,
 * edges and groups come out in the same order for the same index.
 */
export function buildDiagram(
  source: DiagramSource,
  raw: DiagramSpec,
  input: DiagramInput = {},
): DiagramModel {
  const spec = normalizeSpec(raw);
  const body = BUILDERS[spec.kind](source, spec, input);
  return { spec, title: diagramTitle(spec), ...body };
}
