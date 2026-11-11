// The code index's answers as the Assistant's tools give them
// (docs/plans/code-index.md › Tools): short lines, each with its place
// (`repo/path:line`) and id, so a small local model can read them and pass
// an id to the next tool. MCP gets the same results as data instead.

import type {
  Ambiguous,
  CodeFlowResult,
  CodeReadResult,
  CodeRef,
  CodeRouteRef,
  CodeSearchResult,
  CodeSymbolResult,
  CodeTraceResult,
  LinkedRef,
  TraceRef,
} from './api';

const MAX_DOC = 160;

/** `function total(order: Order): number — shop/src/total.ts:3`. */
export function refLine(ref: CodeRef): string {
  const what =
    ref.kind === 'symbol'
      ? (ref.signature ?? `${ref.symbolKind ?? 'symbol'} ${ref.label}`)
      : ref.kind === 'command'
        ? `command ${ref.label}`
        : ref.label;
  return ref.at ? `${what} — ${ref.at}` : what;
}

const shortDoc = (doc: string | undefined) =>
  doc
    ? `\n    ${doc.length > MAX_DOC ? `${doc.slice(0, MAX_DOC)}…` : doc}`
    : '';

/** How sure an edge is, in a word a model reads: only name-matches are marked. */
const sure = (method: string) =>
  method === 'name-match' ? ' (by name only)' : '';

function linkedLines(title: string, list: LinkedRef[]): string[] {
  if (list.length === 0) return [];
  return [
    `${title}:`,
    ...list.map(
      (one) =>
        `- ${refLine(one.ref)}${one.at && one.at !== one.ref.at ? ` (at ${one.at})` : ''}${sure(one.method)} [id: ${one.ref.id}]`,
    ),
  ];
}

export function ambiguousText(asked: string, result: Ambiguous): string {
  return [
    `"${asked}" matches ${result.candidates.length}; call again with one id:`,
    ...result.candidates.map((one) => `- ${refLine(one)} [id: ${one.id}]`),
  ].join('\n');
}

const notFound = (asked: string) =>
  `Nothing in the code index is named "${asked}". Try code_search with words from it.`;

export function searchText(query: string, result: CodeSearchResult): string {
  if (result.hits.length === 0)
    return `No symbols match "${query}". Try other words, or the search tool for text.`;
  return [
    `${result.hits.length} symbols for "${query}", best first:`,
    ...result.hits.map(
      (hit) => `- ${refLine(hit)} [id: ${hit.id}]${shortDoc(hit.doc)}`,
    ),
  ].join('\n');
}

export function symbolText(
  asked: string,
  result: CodeSymbolResult | Ambiguous | null,
): string {
  if (!result) return notFound(asked);
  if ('candidates' in result) return ambiguousText(asked, result);
  const { symbol } = result;
  return [
    `${refLine(symbol)} [id: ${symbol.id}]`,
    ...(symbol.doc ? [`Doc: ${symbol.doc}`] : []),
    ...(result.members.length
      ? [
          'Members:',
          ...result.members.map((one) => `- ${refLine(one)} [id: ${one.id}]`),
        ]
      : []),
    ...linkedLines('Handles', result.handles),
    ...linkedLines('Called by', result.callers),
    ...linkedLines('Calls', result.callees),
    ...linkedLines('Implemented by', result.implementations),
    ...linkedLines('Implements', result.implements),
    ...(result.callers.length + result.callees.length === 0
      ? ['No calls found to or from it in the index.']
      : []),
  ].join('\n');
}

export function readText(
  asked: string,
  result: CodeReadResult | Ambiguous | null,
): string {
  if (!result) return notFound(asked);
  if ('candidates' in result) return ambiguousText(asked, result);
  return [
    `${refLine(result.symbol)} (lines ${result.startLine}-${result.endLine})`,
    result.text,
    ...(result.cut
      ? [`[${result.cut} more lines: read_file for the rest]`]
      : []),
  ].join('\n');
}

function treeLines(tree: TraceRef, depth: number, out: string[]) {
  const via = tree.via ? `${tree.via.kind} → ` : '';
  out.push(
    `${'  '.repeat(depth)}${depth ? '- ' : ''}${via}${refLine(tree.ref)}${tree.via ? sure(tree.via.method) : ''}${tree.repeated ? ' (above)' : ''}`,
  );
  for (const child of tree.children) treeLines(child, depth + 1, out);
}

export function traceText(
  asked: string,
  result: CodeTraceResult | Ambiguous | null,
): string {
  if (!result) return notFound(asked);
  if ('candidates' in result) return ambiguousText(asked, result);
  const out: string[] = [
    result.direction === 'callers'
      ? `What reaches ${result.tree.ref.label} (callers, nearest first):`
      : `What ${result.tree.ref.label} reaches (callees):`,
  ];
  treeLines(result.tree, 0, out);
  if (result.tree.children.length === 0)
    out.push(
      result.direction === 'callers'
        ? 'No callers found.'
        : 'It calls nothing indexed.',
    );
  return out.join('\n');
}

export function routesText(routes: CodeRouteRef[]): string {
  if (routes.length === 0)
    return 'No HTTP routes found in the linked repositories.';
  return [
    `${routes.length} routes:`,
    ...routes.map(
      ({ route, handler, callers }) =>
        `- ${route.label} — ${handler ? `${handler.label} ${handler.at ?? ''}`.trim() : (route.at ?? '')}${
          callers.length
            ? ` · called from ${callers.map((one) => one.at ?? one.ref.at).join(', ')}`
            : ''
        }`,
    ),
  ].join('\n');
}

export function flowText(
  asked: string,
  result: CodeFlowResult | Ambiguous | null,
): string {
  if (!result) return `No route "${asked}". code_routes lists them.`;
  if ('candidates' in result) return ambiguousText(asked, result);
  const out = [`Flow of ${result.route.label}:`];
  treeLines(result.tree, 0, out);
  if (result.io.length)
    out.push(
      'Leaves the code at:',
      ...result.io.map(
        (one) =>
          `- ${one.kind === 'runs' ? 'runs' : 'HTTP'} ${one.to.label}${one.to.at ? ` (${one.to.at})` : ''} from ${one.from.label}${one.at ? ` at ${one.at}` : ''}`,
      ),
    );
  return out.join('\n');
}
