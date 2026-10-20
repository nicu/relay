// A file's structure without its bodies: classes, interfaces, functions and
// methods with their signatures and line ranges. Parsed with tree-sitter
// (TypeScript, TSX, C#; JavaScript through the TSX grammar).

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Language, Parser, type Node } from 'web-tree-sitter';
import { upgradeDylink } from './dylink';

const require = createRequire(import.meta.url);

type Grammar = 'typescript' | 'tsx' | 'c_sharp';

const GRAMMARS: Record<string, Grammar> = {
  '.ts': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.tsx': 'tsx',
  '.js': 'tsx',
  '.jsx': 'tsx',
  '.mjs': 'tsx',
  '.cjs': 'tsx',
  '.cs': 'c_sharp',
};

/** Wasm files resolved from node_modules, so dev and packaged builds find them. */
const wasm = (request: string) => readFile(require.resolve(request));

let ready: Promise<void> | undefined;
const parsers = new Map<Grammar, Promise<Parser>>();

/** The runtime, started once; tried again on the next call if it failed. */
function init(): Promise<void> {
  ready ??= wasm('web-tree-sitter/web-tree-sitter.wasm').then((bytes) =>
    Parser.init({ wasmBinary: bytes }),
  );
  ready.catch(() => (ready = undefined));
  return ready;
}

/** One parser per language, kept. */
function parserFor(grammar: Grammar): Promise<Parser> {
  let parser = parsers.get(grammar);
  if (!parser) {
    parser = init()
      .then(() => wasm(`tree-sitter-wasms/out/tree-sitter-${grammar}.wasm`))
      .then((bytes) => Language.load(upgradeDylink(bytes)))
      .then((language) => new Parser().setLanguage(language));
    parsers.set(grammar, parser);
    parser.catch(() => parsers.delete(grammar));
  }
  return parser;
}

/** Declarations listed, and whether their members are listed under them. */
const DECLARATIONS: Record<string, { container?: boolean }> = {
  // TypeScript, TSX
  class_declaration: { container: true },
  abstract_class_declaration: { container: true },
  interface_declaration: { container: true },
  internal_module: { container: true },
  module: { container: true },
  enum_declaration: {},
  type_alias_declaration: {},
  function_declaration: {},
  generator_function_declaration: {},
  function_signature: {},
  method_definition: {},
  method_signature: {},
  abstract_method_signature: {},
  // C#
  namespace_declaration: { container: true },
  file_scoped_namespace_declaration: { container: true },
  struct_declaration: { container: true },
  record_declaration: { container: true },
  record_struct_declaration: { container: true },
  method_declaration: {},
  constructor_declaration: {},
  property_declaration: {},
  delegate_declaration: {},
  local_function_statement: {},
};

/** Wrappers looked through to the declarations inside them. */
const PASS_THROUGH = new Set([
  'program',
  'export_statement',
  'ambient_declaration',
  'expression_statement',
  'compilation_unit',
  'class_body',
  'interface_body',
  'object_type',
  'statement_block',
  'declaration_list',
]);

const MAX_ENTRIES = 400;
const MAX_SIGNATURE = 200;

/** Where a declaration's text starts: at `export` when it has one. */
function startOf(node: Node): number {
  return node.parent?.type === 'export_statement' ||
    node.parent?.type === 'ambient_declaration'
    ? node.parent.startIndex
    : node.startIndex;
}

/** `source` from `start` to `end` on one line, without a trailing `{`, `=`, `=>`. */
function oneLine(source: string, start: number, end: number): string {
  const text = source
    .slice(start, end)
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/,?\s+\)/g, ')')
    .replace(/\s*(=>|[{=:;])\s*$/, '')
    .trim();
  return text.length > MAX_SIGNATURE
    ? `${text.slice(0, MAX_SIGNATURE)}…`
    : text;
}

/** The declaration up to its body. */
function signature(source: string, node: Node, body: Node | null): string {
  return oneLine(source, startOf(node), body ? body.startIndex : node.endIndex);
}

function bodyOf(node: Node): Node | null {
  return (
    node.childForFieldName('body') ??
    node.namedChildren.find((child) => child?.type === 'accessor_list') ??
    null
  );
}

/** `const name = (…) => …` and class fields holding functions. */
function functionValue(node: Node): { name: Node; value: Node } | null {
  const name = node.childForFieldName('name');
  const value = node.childForFieldName('value');
  if (
    name &&
    value &&
    ['arrow_function', 'function_expression', 'function'].includes(value.type)
  )
    return { name, value };
  return null;
}

function walk(source: string, node: Node, depth: number, out: string[]) {
  for (const child of node.namedChildren) {
    if (!child || out.length >= MAX_ENTRIES) return;
    const range = `${child.startPosition.row + 1}-${child.endPosition.row + 1}`;
    const line = (text: string) =>
      out.push(`${'  '.repeat(depth)}${range}  ${text}`);
    const kind = DECLARATIONS[child.type];
    if (kind) {
      const body = bodyOf(child);
      line(signature(source, child, body));
      if (kind.container) walk(source, body ?? child, depth + 1, out);
      continue;
    }
    const declarators =
      child.type === 'lexical_declaration' ||
      child.type === 'variable_declaration'
        ? child.namedChildren
        : child.type === 'public_field_definition' ||
            child.type === 'field_definition'
          ? [child]
          : null;
    if (declarators) {
      const exported = child.parent?.type === 'export_statement';
      for (const declarator of declarators) {
        if (!declarator) continue;
        const fn = functionValue(declarator);
        const name = fn?.name ?? declarator.childForFieldName('name');
        // Functions held in names, and exported constants by name only.
        if (!name || (!fn && !exported)) continue;
        // `export const` and the like, then the name.
        const keyword = oneLine(
          source,
          startOf(child),
          declarators[0]?.startIndex ?? child.startIndex,
        );
        const head =
          declarator === child
            ? oneLine(source, startOf(child), name.endIndex)
            : `${keyword} ${name.text}`;
        line(
          fn
            ? `${head} = ${oneLine(source, fn.value.startIndex, fn.value.childForFieldName('body')?.startIndex ?? fn.value.endIndex)}`
            : head,
        );
      }
      continue;
    }
    if (PASS_THROUGH.has(child.type)) walk(source, child, depth, out);
  }
}

/** The outline of `source` (from `file`, for its language), or why there is none. */
export async function outline(file: string, source: string): Promise<string> {
  const grammar = GRAMMARS[path.extname(file).toLowerCase()];
  if (!grammar)
    return `Outline is not supported for ${path.extname(file) || 'this file'}; supported: TypeScript, TSX, JavaScript, C#. Use read_file.`;
  const parser = await parserFor(grammar);
  const tree = parser.parse(source);
  if (!tree) return `Could not parse ${file}.`;
  try {
    const out: string[] = [];
    walk(source, tree.rootNode, 0, out);
    if (out.length === 0) return `${file}: no declarations found.`;
    const more =
      out.length >= MAX_ENTRIES ? `\n[stopped at ${MAX_ENTRIES} entries]` : '';
    return `${file} (lines: declaration)\n${out.join('\n')}${more}`;
  } finally {
    tree.delete();
  }
}
