// One file's facts for the code index (docs/plans/code-index.md › Facts):
// its declarations, imports, calls and what the detectors find, read with
// tree-sitter. Deterministic and per file, so the index caches it by git
// blob: a file that didn't change isn't parsed again. Resolving names
// across files is src/shared/code/build.ts's.

import path from 'node:path';
import { Query, type Language, type Node } from 'web-tree-sitter';
import { DETECTORS, type Detector } from '../../shared/code/detectors';
import { unquote, verbOf } from '../../shared/code/routes';
import type {
  CodeGrammar,
  DetectedFact,
  FactCall,
  FactImport,
  FactSymbol,
  FileFacts,
  SymbolKind,
} from '../../shared/code/types';
import { bodyOf, GRAMMARS, signature } from '../assistant/tools/outline';
import { parserFor } from '../tree-sitter/grammars';

/** The grammar the index parses `file` with; null for files it doesn't read. */
export function grammarOf(file: string): CodeGrammar | null {
  const grammar = GRAMMARS[path.extname(file).toLowerCase()];
  return grammar === 'typescript' || grammar === 'tsx' || grammar === 'c_sharp'
    ? grammar
    : null;
}

const DECLARATIONS: Record<string, SymbolKind> = {
  class_declaration: 'class',
  abstract_class_declaration: 'class',
  interface_declaration: 'interface',
  type_alias_declaration: 'type',
  enum_declaration: 'enum',
  function_declaration: 'function',
  generator_function_declaration: 'function',
  method_definition: 'method',
  method_signature: 'method',
  abstract_method_signature: 'method',
  internal_module: 'namespace',
  // C#
  struct_declaration: 'class',
  record_declaration: 'class',
  record_struct_declaration: 'class',
  method_declaration: 'method',
  constructor_declaration: 'constructor',
  property_declaration: 'property',
  local_function_statement: 'function',
};

const FUNCTION_VALUES = new Set([
  'arrow_function',
  'function_expression',
  'function',
]);
const MAX_DOC = 300;

/** Queries compiled once per grammar and detector. */
const compiled = new Map<string, Query>();
function queryFor(
  language: Language,
  grammar: CodeGrammar,
  detector: Detector,
) {
  const key = `${grammar}\n${detector.id}\n${detector.query}`;
  let query = compiled.get(key);
  if (!query) {
    query = new Query(language, detector.query);
    compiled.set(key, query);
  }
  return query;
}

/** The declaration a decorator or attribute decorates. */
function decorated(node: Node): Node | null {
  let at: Node | null = node;
  // A C# attribute sits in an attribute list on its declaration.
  if (at.type === 'attribute') at = at.parent?.parent ?? null;
  else if (at.type === 'decorator') {
    const parent = at.parent;
    if (!parent) return null;
    if (parent.type === 'export_statement')
      return parent.childForFieldName('declaration');
    if (parent.type === 'class_body') {
      // Decorators come before the member they decorate.
      let next = at.nextNamedSibling;
      while (next && next.type === 'decorator') next = next.nextNamedSibling;
      return next;
    }
    return parent;
  }
  return at;
}

/** A string or template's text, its quotes off. */
const literal = (node: Node) => unquote(node.text);

/** `{ method: 'POST' }` among a call's arguments, if any. */
function optionsVerb(args: Node | undefined): string | null {
  for (const arg of args?.namedChildren ?? []) {
    if (arg?.type !== 'object') continue;
    for (const pair of arg.namedChildren) {
      if (pair?.type !== 'pair') continue;
      const key = pair.childForFieldName('key')?.text.replace(/['"]/g, '');
      const value = pair.childForFieldName('value');
      if (key === 'method' && value && /^['"`]/.test(value.text))
        return verbOf(literal(value)) ?? literal(value).toUpperCase();
    }
  }
  return null;
}

/** A callee as written, in one shape: `this.svc.find`, `*.then` when its receiver isn't a name. */
function calleeText(fn: Node): string | null {
  const text = fn.text
    .replace(/\?\./g, '.')
    .replace(/!\./g, '.')
    .replace(/<[^<>]*>/g, '')
    .replace(/\s+/g, '');
  if (/^[\w$]+(\.[\w$]+)*$/.test(text)) return text;
  const last = /\.([\w$]+)$/.exec(text);
  return last ? `*.${last[1]}` : null;
}

/** The doc comment just before a declaration (or its `export`, decorators, attributes). */
function docOf(node: Node): string {
  let at: Node = node;
  if (at.parent?.type === 'export_statement') at = at.parent;
  const lines: string[] = [];
  let previous = at.previousNamedSibling;
  // Decorators between the comment and a member.
  while (previous?.type === 'decorator')
    previous = previous.previousNamedSibling;
  while (previous?.type === 'comment') {
    const text = previous.text;
    if (text.startsWith('/**')) {
      lines.unshift(text);
      break;
    }
    if (!text.startsWith('///')) break;
    lines.unshift(text);
    previous = previous.previousNamedSibling;
  }
  const doc = lines
    .join('\n')
    .replace(/^\/\*\*|\*\/$/g, '')
    .replace(/^\s*(\/\/\/|\*)\s?/gm, '')
    .replace(/<\/?(summary|remarks|returns|para)>/g, '')
    .replace(/<(param|see|paramref)\s+\w+="([^"]*)"\s*\/?>/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
  return doc.length > MAX_DOC ? `${doc.slice(0, MAX_DOC)}…` : doc;
}

/** A signature without its leading decorators (`@Get(':id')`) and attributes (`[HttpGet]`). */
export function withoutDecorations(text: string): string {
  let at = 0;
  for (;;) {
    while (text[at] === ' ') at++;
    const open = text[at] === '[' ? '[' : text[at] === '@' ? '@' : null;
    if (!open) return text.slice(at);
    if (open === '@') {
      const name = /^@[\w.]+/.exec(text.slice(at));
      if (!name) return text.slice(at);
      at += name[0].length;
      if (text[at] !== '(') continue;
    }
    // A balanced (…) or […].
    const [start, end] = text[at] === '(' ? ['(', ')'] : ['[', ']'];
    let depth = 0;
    let i = at;
    for (; i < text.length; i++) {
      if (text[i] === start) depth++;
      else if (text[i] === end && --depth === 0) break;
    }
    if (i >= text.length) return text.slice(at);
    at = i + 1;
  }
}

/** A type annotation's name: `OrdersService`, `Repo<Order>` → `Repo`. */
function typeName(node: Node | null): string | null {
  if (!node) return null;
  const text = node.text.replace(/^:\s*/, '').replace(/<.*$/s, '').trim();
  return /^[\w.]+$/.test(text) ? (text.split('.').pop() ?? null) : null;
}

/** A class's fields, properties and constructor parameters that have a type. */
function membersOf(body: Node | null): { name: string; type: string }[] {
  const out: { name: string; type: string }[] = [];
  const add = (name: string | undefined, type: string | null) => {
    if (name && type) out.push({ name, type });
  };
  for (const member of body?.namedChildren ?? []) {
    if (!member) continue;
    switch (member.type) {
      case 'public_field_definition':
      case 'property_signature':
        add(
          member.childForFieldName('name')?.text,
          typeName(member.childForFieldName('type')),
        );
        break;
      case 'method_definition':
        if (member.childForFieldName('name')?.text !== 'constructor') break;
        for (const param of member.childForFieldName('parameters')
          ?.namedChildren ?? [])
          if (
            param?.type === 'required_parameter' ||
            param?.type === 'optional_parameter'
          )
            add(
              param.childForFieldName('pattern')?.text,
              typeName(param.childForFieldName('type')),
            );
        break;
      // C#
      case 'field_declaration': {
        const declaration = member.namedChildren.find(
          (child) => child?.type === 'variable_declaration',
        );
        const type = typeName(declaration?.childForFieldName('type') ?? null);
        for (const declarator of declaration?.namedChildren ?? [])
          if (declarator?.type === 'variable_declarator')
            add(
              declarator.namedChildren[0]?.text ??
                declarator.childForFieldName('name')?.text,
              type,
            );
        break;
      }
      case 'property_declaration':
        add(
          member.childForFieldName('name')?.text,
          typeName(member.childForFieldName('type')),
        );
        break;
      case 'constructor_declaration':
        for (const param of member.childForFieldName('parameters')
          ?.namedChildren ?? [])
          if (param?.type === 'parameter')
            add(
              param.childForFieldName('name')?.text,
              typeName(param.childForFieldName('type')),
            );
        break;
    }
  }
  return out;
}

/** A class's base class and interfaces by name. */
function basesOf(node: Node): string[] {
  const out: string[] = [];
  for (const child of node.namedChildren) {
    if (child?.type === 'class_heritage' || child?.type === 'base_list') {
      const walk = (at: Node) => {
        for (const part of at.namedChildren) {
          if (!part) continue;
          if (
            [
              'identifier',
              'type_identifier',
              'generic_name',
              'generic_type',
              'qualified_name',
              'member_expression',
              'nested_type_identifier',
            ].includes(part.type)
          ) {
            const name = typeName(part);
            if (name) out.push(name);
          } else walk(part);
        }
      };
      walk(child);
    }
    if (child?.type === 'extends_type_clause') {
      for (const part of child.namedChildren) {
        const name = typeName(part);
        if (name) out.push(name);
      }
    }
  }
  return out;
}

const isExported = (node: Node) =>
  node.parent?.type === 'export_statement' ||
  node.namedChildren.some(
    (child) => child?.type === 'modifier' && child.text === 'public',
  );

/**
 * The facts of `source` (the file at `file`), or null when the index
 * doesn't read its language. `detectors` default to the built-in ones.
 */
export async function extractFacts(
  file: string,
  source: string,
  detectors: readonly Detector[] = DETECTORS,
): Promise<FileFacts | null> {
  const grammar = grammarOf(file);
  if (!grammar) return null;
  const parser = await parserFor(grammar);
  const language = parser.language;
  const tree = parser.parse(source);
  if (!tree || !language) return null;
  try {
    return factsOf(tree.rootNode, source, grammar, language, detectors);
  } finally {
    tree.delete();
  }
}

interface RawMatch {
  detector: Detector;
  captures: Map<string, Node>;
}

function factsOf(
  root: Node,
  source: string,
  grammar: CodeGrammar,
  language: Language,
  detectors: readonly Detector[],
): FileFacts {
  // 1. What the detectors match, and the inline handlers they name.
  const matches: RawMatch[] = [];
  /** Inline functions that handle a route or command: symbols of their own. */
  const inline = new Map<number, string>();
  for (const detector of detectors) {
    if (!detector.grammars.includes(grammar)) continue;
    for (const match of queryFor(language, grammar, detector).matches(root)) {
      const captures = new Map<string, Node>();
      for (const capture of match.captures)
        if (!captures.has(capture.name))
          captures.set(capture.name, capture.node);
      matches.push({ detector, captures });
      const handler = handlerNode(captures.get('args'));
      if (handler && FUNCTION_VALUES.has(handler.type)) {
        inline.set(handler.id, inlineName(detector, captures));
      }
    }
  }

  // 2. Declarations, with their qualified names by node.
  const symbols: FactSymbol[] = [];
  const qualifiedOf = new Map<number, string>();
  let namespace: string | undefined;
  let defaultExport: string | undefined;
  const declare = (
    node: Node,
    name: string,
    kind: SymbolKind,
    parent: string | undefined,
    body: Node | null,
    sigNode: Node = node,
  ) => {
    const qualified = parent ? `${parent}.${name}` : name;
    qualifiedOf.set(node.id, qualified);
    const symbol: FactSymbol = {
      name,
      qualified,
      kind,
      signature: withoutDecorations(signature(source, sigNode, body)),
      doc: docOf(sigNode),
      line: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
      exported: isExported(sigNode) || (!!parent && isExported(node)),
    };
    if (parent) symbol.parent = parent;
    if (kind === 'class' || kind === 'interface') {
      const members = membersOf(body);
      if (members.length) symbol.members = members;
      const bases = basesOf(node);
      if (bases.length) symbol.bases = bases;
    }
    symbols.push(symbol);
    return qualified;
  };

  const walk = (node: Node, parent: string | undefined) => {
    for (const child of node.namedChildren) {
      if (!child) continue;
      let inside = parent;
      const kind = DECLARATIONS[child.type];
      const name = child.childForFieldName('name')?.text;
      if (child.type === 'class_declaration' && grammar === 'c_sharp' && name) {
        inside = declare(child, name, 'class', parent, bodyOf(child));
      } else if (child.type === 'interface_declaration' && name) {
        inside = declare(child, name, 'interface', parent, bodyOf(child));
      } else if (kind && name) {
        const method =
          child.type === 'method_definition' && name === 'constructor';
        inside = declare(
          child,
          name,
          method ? 'constructor' : kind,
          parent,
          bodyOf(child),
        );
        if (
          child.parent?.type === 'export_statement' &&
          child.parent.text.startsWith('export default')
        )
          defaultExport = inside;
      } else if (
        (child.type === 'namespace_declaration' ||
          child.type === 'file_scoped_namespace_declaration') &&
        name
      ) {
        // A namespace scopes types without naming them: `Orders`, not `Shop.Api.Orders`.
        namespace = name;
      } else if (child.type === 'variable_declarator') {
        const value = child.childForFieldName('value');
        if (name && value && FUNCTION_VALUES.has(value.type)) {
          const statement = child.parent;
          inside = declare(
            child,
            name,
            parent ? 'method' : 'function',
            parent,
            value.childForFieldName('body'),
            statement && !parent ? statement : child,
          );
          // `export const x = …`: the statement's export.
          if (statement?.parent?.type === 'export_statement')
            symbols[symbols.length - 1].exported = true;
        }
      } else if (
        child.type === 'public_field_definition' ||
        child.type === 'field_definition'
      ) {
        const value = child.childForFieldName('value');
        if (name && value && FUNCTION_VALUES.has(value.type))
          inside = declare(
            child,
            name,
            'method',
            parent,
            value.childForFieldName('body'),
          );
      } else if (inline.has(child.id)) {
        inside = declare(
          child,
          inline.get(child.id)!,
          'function',
          undefined,
          child.childForFieldName('body'),
        );
        symbols[symbols.length - 1].signature = signature(
          source,
          child,
          child.childForFieldName('body'),
        );
      } else if (
        child.type === 'export_statement' &&
        child.text.startsWith('export default') &&
        child.namedChildren.length === 1 &&
        child.namedChildren[0]?.type === 'identifier'
      ) {
        defaultExport = child.namedChildren[0].text;
      }
      walk(child, inside);
    }
  };
  walk(root, undefined);

  /** The innermost declaration holding `node`, by qualified name. */
  const enclosing = (node: Node): string | null => {
    for (let at: Node | null = node.parent; at; at = at.parent) {
      const qualified = qualifiedOf.get(at.id);
      if (qualified !== undefined) return qualified;
    }
    return null;
  };

  // 3. Imports and re-exports.
  const imports: FactImport[] = [];
  const exportedNames = new Set<string>();
  for (const child of root.namedChildren) {
    if (!child) continue;
    const line = child.startPosition.row + 1;
    if (child.type === 'import_statement') {
      const specifier = child.childForFieldName('source');
      if (!specifier) continue;
      const entry: FactImport = {
        specifier: literal(specifier),
        names: [],
        line,
      };
      const clause = child.namedChildren.find(
        (one) => one?.type === 'import_clause',
      );
      for (const part of clause?.namedChildren ?? []) {
        if (!part) continue;
        if (part.type === 'identifier')
          entry.names.push({ imported: 'default', local: part.text });
        else if (part.type === 'namespace_import')
          entry.namespace = part.namedChildren[0]?.text;
        else if (part.type === 'named_imports')
          for (const spec of part.namedChildren) {
            const imported = spec?.childForFieldName('name')?.text;
            if (imported)
              entry.names.push({
                imported,
                local: spec?.childForFieldName('alias')?.text ?? imported,
              });
          }
      }
      imports.push(entry);
    } else if (child.type === 'export_statement') {
      const specifier = child.childForFieldName('source');
      const clause = child.namedChildren.find(
        (one) => one?.type === 'export_clause',
      );
      if (specifier) {
        const entry: FactImport = {
          specifier: literal(specifier),
          names: [],
          reexport: true,
          line,
        };
        if (!clause) entry.all = true;
        for (const spec of clause?.namedChildren ?? []) {
          const imported = spec?.childForFieldName('name')?.text;
          if (imported)
            entry.names.push({
              imported,
              local: spec?.childForFieldName('alias')?.text ?? imported,
            });
        }
        imports.push(entry);
      } else
        for (const spec of clause?.namedChildren ?? []) {
          const name = spec?.childForFieldName('name')?.text;
          if (name) exportedNames.add(name);
        }
    } else if (child.type === 'using_directive') {
      const name = child.namedChildren[0]?.text;
      if (name) imports.push({ specifier: name, names: [], line });
    }
  }
  for (const symbol of symbols)
    if (!symbol.parent && exportedNames.has(symbol.name))
      symbol.exported = true;

  // 4. Calls.
  const calls: FactCall[] = [];
  const visit = (node: Node) => {
    for (const child of node.namedChildren) {
      if (!child) continue;
      let callee: string | null = null;
      if (
        child.type === 'call_expression' ||
        child.type === 'invocation_expression'
      ) {
        const fn = child.childForFieldName('function');
        if (fn && fn.type !== 'import') callee = calleeText(fn);
      } else if (
        child.type === 'new_expression' ||
        child.type === 'object_creation_expression'
      ) {
        const type = typeName(
          child.childForFieldName('constructor') ??
            child.childForFieldName('type'),
        );
        if (type) callee = `new:${type}`;
      }
      // A decorator's call (`@Get(':id')`) is a detector's, not a call.
      if (callee && child.parent?.type !== 'decorator')
        calls.push({
          callee,
          from: enclosing(child),
          line: child.startPosition.row + 1,
        });
      visit(child);
    }
  };
  visit(root);

  // 5. What the detectors found.
  const detected: DetectedFact[] = [];
  for (const { detector, captures } of matches) {
    const fields: Record<string, string> = {};
    for (const [name, node] of captures) {
      if (name.startsWith('_') || name === 'args' || name === 'target')
        continue;
      fields[name] =
        name === 'method' ? node.text.replace(/<.*$/s, '') : literal(node);
    }
    const args = captures.get('args');
    if (fields.path === undefined && args && detector.kind === 'route') {
      // A decorator's path is its first argument, if a string.
      const first = args.namedChildren[0];
      fields.path = first && /^['"`]/.test(first.text) ? literal(first) : '';
    }
    if (detector.kind === 'http-call' && !fields.method) {
      const verb = optionsVerb(args) ?? detector.verb;
      if (verb) fields.verb = verb;
    }
    const handler = handlerNode(args);
    if (handler) {
      const own = inline.get(handler.id);
      if (own) fields.handler = own;
      else {
        const text = calleeText(handler);
        if (text && !text.startsWith('*.')) fields.handler = text;
      }
    }
    const anchor = captures.get('target') ?? captures.values().next().value!;
    const target = captures.has('target') ? decorated(anchor) : null;
    const fact: DetectedFact = {
      detector: detector.id,
      kind: detector.kind,
      line: anchor.startPosition.row + 1,
      from: target ? (qualifiedOf.get(target.id) ?? null) : enclosing(anchor),
      fields,
    };
    if (target) fact.decorates = true;
    if (detector.kind === 'route-prefix' && target)
      fact.range = [target.startPosition.row + 1, target.endPosition.row + 1];
    // A prefix on something other than a class (an action's [Route]) isn't one.
    if (detector.kind === 'route-prefix' && !fact.range) continue;
    detected.push(fact);
  }

  const facts: FileFacts = { symbols, imports, calls, detected };
  if (namespace) facts.namespace = namespace;
  if (defaultExport) facts.defaultExport = defaultExport;
  return facts;
}

/** A handler: a call's last argument, when it has more than its path. */
function handlerNode(args: Node | undefined): Node | null {
  const list = args?.namedChildren.filter((one): one is Node => !!one) ?? [];
  if (list.length < 2) return null;
  const last = list[list.length - 1];
  // C#: an argument wraps its expression.
  return last.type === 'argument' ? (last.namedChildren[0] ?? null) : last;
}

/** An inline handler's name: the route (`GET /api/orders`) or command it handles. */
function inlineName(detector: Detector, captures: Map<string, Node>): string {
  if (detector.kind === 'command-handle')
    return `command ${literal(captures.get('id')!)}`;
  const method = captures.get('method');
  const verb = (method && verbOf(method.text)) ?? detector.verb ?? 'ANY';
  const pathNode = captures.get('path');
  return `${verb} ${pathNode ? literal(pathNode) : ''}`.trim();
}
