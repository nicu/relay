// What the code index's queries return (docs/plans/code-index.md › Tools):
// to MCP clients as data, to the Assistant as short text (answers.ts).
// Every place is `repo/path:line`, so a reader can open it.

import type { TraceNode } from './graph';
import type {
  CodeNode,
  EdgeKind,
  EdgeMethod,
  NodeKind,
  SymbolKind,
} from './types';

/** A node as answers name it. */
export interface CodeRef {
  id: string;
  kind: NodeKind;
  label: string;
  symbolKind?: SymbolKind;
  /** `shop/src/orders/api.ts:12`; none for an endpoint or command. */
  at?: string;
  signature?: string;
  doc?: string;
}

/** A node one edge away, and how the edge was found. */
export interface LinkedRef {
  ref: CodeRef;
  kind: EdgeKind;
  method: EdgeMethod;
  /** Where the edge is written (the call's line). */
  at?: string;
}

/** Several nodes match what was asked: the caller picks one by id. */
export interface Ambiguous {
  candidates: CodeRef[];
}

export interface CodeSearchResult {
  hits: CodeRef[];
}

export interface CodeSymbolResult {
  symbol: CodeRef;
  /** A class's or interface's members. */
  members: CodeRef[];
  callers: LinkedRef[];
  callees: LinkedRef[];
  /** Implementations (of an interface or its method), or what it implements. */
  implementations: LinkedRef[];
  implements: LinkedRef[];
  /** Routes and commands it handles. */
  handles: LinkedRef[];
}

export interface CodeReadResult {
  symbol: CodeRef;
  startLine: number;
  endLine: number;
  /** The lines, numbered: `12  export function total(…) {`. */
  text: string;
  /** Lines left out after `endLine` of a long body. */
  cut?: number;
}

/** A trace as answers show it: each node with how it was reached. */
export interface TraceRef {
  ref: CodeRef;
  via?: { kind: EdgeKind; method: EdgeMethod; at?: string };
  children: TraceRef[];
  repeated?: true;
}

export interface CodeTraceResult {
  direction: 'callees' | 'callers';
  tree: TraceRef;
}

export interface CodeRouteRef {
  route: CodeRef;
  handler: CodeRef | null;
  /** Calls to it, from any linked repository. */
  callers: LinkedRef[];
}

export interface CodeFlowResult {
  route: CodeRef;
  /** Route → handler → calls, implementations resolved. */
  tree: TraceRef;
  /** What the flow reaches outside its code: HTTP calls (routes or endpoints) and commands. */
  io: {
    from: CodeRef;
    to: CodeRef;
    kind: EdgeKind;
    method: EdgeMethod;
    at?: string;
  }[];
}

/** `repo/path:line` for a node, or for an edge's place. */
export function placeOf(
  node: Pick<CodeNode, 'repo' | 'path' | 'line'>,
): string | undefined {
  return node.repo && node.path
    ? `${node.repo}/${node.path}${node.line ? `:${node.line}` : ''}`
    : undefined;
}

export function refOf(node: CodeNode): CodeRef {
  const at = placeOf(node);
  return {
    id: node.id,
    kind: node.kind,
    label: node.label,
    ...(node.symbolKind ? { symbolKind: node.symbolKind } : {}),
    ...(at ? { at } : {}),
    ...(node.signature ? { signature: node.signature } : {}),
    ...(node.doc ? { doc: node.doc } : {}),
  };
}

/** A trace's tree as answers show it. */
export function traceRefOf(tree: TraceNode): TraceRef {
  return {
    ref: refOf(tree.node),
    ...(tree.via
      ? {
          via: {
            kind: tree.via.kind,
            method: tree.via.method,
            ...(tree.via.at
              ? { at: `${tree.via.at.file}:${tree.via.at.line}` }
              : {}),
          },
        }
      : {}),
    children: tree.children.map(traceRefOf),
    ...(tree.repeated ? { repeated: true as const } : {}),
  };
}
