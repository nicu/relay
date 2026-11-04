// TypeScript, TSX and JavaScript (through the TSX grammar): what exported
// declarations are called, which calls they make, which constants hold
// literals, which branches check a flag and which templates are sent.

import type { Node } from 'web-tree-sitter';
import {
  argumentMentionsTemplate,
  isFlagCall,
  isNoise,
  isTemplateName,
  isUpperCase,
  mentionsTemplate,
  settle,
  unescape,
  type Declared,
  type Doc,
  type Fact,
  type FileFacts,
  type Literal,
} from './facts';
import { inCondition, kids, lineOf, paragraphs } from './syntax';

interface Scope {
  /** The enclosing class, while inside one. */
  className: string | null;
  /** Whether the class is exported, for its members' doc comments. */
  exportedClass: boolean;
  /** The enclosing `Class.method` or function. */
  symbol: string | null;
  /** Whether code here runs in a function, where calls count. */
  inFunction: boolean;
}

const FUNCTIONS = new Set([
  'arrow_function',
  'function_expression',
  'function',
  'generator_function',
]);

const exportOf = (node: Node): Node | null =>
  node.parent?.type === 'export_statement' ? node.parent : null;

/** Whether a declaration sits at the top of the module, exported or not. */
const topLevel = (statement: Node) =>
  statement.parent?.type === 'program' ||
  (statement.parent?.type === 'export_statement' &&
    statement.parent.parent?.type === 'program');

/** The JSDoc right before `node` (or its `export`), cleaned. */
function jsDoc(node: Node): string | null {
  const target = exportOf(node) ?? node;
  const comment = target.previousNamedSibling;
  if (
    comment?.type !== 'comment' ||
    !comment.text.startsWith('/**') ||
    target.startPosition.row - comment.endPosition.row > 1
  )
    return null;
  const lines = comment.text
    .replace(/^\/\*\*/, '')
    .replace(/\*\/$/, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*? ?/, ''));
  // Block tags (`@param`, `@returns`) come after the description: drop them.
  const tag = lines.findIndex((line) => /^\s*@\w/.test(line));
  const text = paragraphs(tag < 0 ? lines : lines.slice(0, tag)).replace(
    /\{@(?:link|linkcode|linkplain)\s+([^}|\s]+)(?:[|\s]\s*([^}]+))?\}/g,
    (_, target: string, label?: string) => (label ?? target).trim(),
  );
  return text || null;
}

/** A literal's value, or undefined when any part of it isn't literal. */
export function literalOf(node: Node): Literal | undefined {
  switch (node.type) {
    case 'string':
      return unescape(node.text.slice(1, -1));
    case 'template_string':
      return kids(node).some((child) => child.type === 'template_substitution')
        ? undefined
        : unescape(node.text.slice(1, -1));
    case 'number': {
      const value = Number(node.text.replace(/_/g, ''));
      return Number.isFinite(value) ? value : undefined;
    }
    case 'true':
      return true;
    case 'false':
      return false;
    case 'null':
      return null;
    case 'unary_expression': {
      const argument = node.childForFieldName('argument');
      const value = argument && literalOf(argument);
      return node.text.startsWith('-') && typeof value === 'number'
        ? -value
        : undefined;
    }
    case 'as_expression':
    case 'satisfies_expression':
    case 'parenthesized_expression': {
      const inner = kids(node)[0];
      return inner ? literalOf(inner) : undefined;
    }
    case 'array': {
      const out: Literal[] = [];
      for (const child of kids(node)) {
        const value = literalOf(child);
        if (value === undefined) return undefined;
        out.push(value);
      }
      return out;
    }
    case 'object': {
      const out: Record<string, Literal> = {};
      for (const child of kids(node)) {
        if (child.type !== 'pair') return undefined;
        const key = child.childForFieldName('key');
        const value = child.childForFieldName('value');
        const name =
          key?.type === 'string'
            ? unescape(key.text.slice(1, -1))
            : key?.type === 'property_identifier' || key?.type === 'number'
              ? key.text
              : undefined;
        const literal = value && literalOf(value);
        if (name === undefined || literal === undefined) return undefined;
        out[name] = literal;
      }
      return out;
    }
    default:
      return undefined;
  }
}

/** The names a callee is reached through: `this.receipts.send` → receipts. */
function receiversOf(node: Node | null): string[] {
  if (!node) return [];
  switch (node.type) {
    case 'identifier':
      return [node.text];
    case 'member_expression':
      return [
        ...receiversOf(node.childForFieldName('object')),
        node.childForFieldName('property')?.text ?? '',
      ].filter(Boolean);
    case 'call_expression':
      return receiversOf(node.childForFieldName('function'));
    case 'non_null_expression':
    case 'parenthesized_expression':
    case 'await_expression':
      return receiversOf(kids(node)[0] ?? null);
    default:
      return [];
  }
}

/** A flag's name from a call's argument: a string, an UPPER_CASE or `Flags.X` constant. */
function flagOf(node: Node | undefined): string | null {
  if (!node) return null;
  const value = literalOf(node);
  if (typeof value === 'string') return value || null;
  if (node.type === 'identifier' && isUpperCase(node.text)) return node.text;
  if (node.type === 'member_expression') {
    const names = receiversOf(node);
    const last = names[names.length - 1] ?? '';
    if (
      names.length > 1 &&
      (isUpperCase(last) ||
        names.slice(0, -1).some((name) => /flag|feature|toggle/i.test(name)))
    )
      return names.join('.');
  }
  return null;
}

function call(node: Node, scope: Scope, out: Fact[]) {
  const fn = node.childForFieldName('function');
  let callee: string;
  let receivers: string[];
  if (fn?.type === 'identifier') {
    callee = fn.text;
    receivers = [];
  } else if (fn?.type === 'member_expression') {
    callee = fn.childForFieldName('property')?.text ?? '';
    receivers = receiversOf(fn.childForFieldName('object'));
  } else return;
  if (!callee) return;
  const args = kids(node.childForFieldName('arguments') ?? node).filter(
    (arg) => arg.id !== fn.id,
  );
  const line = lineOf(node);
  const { symbol } = scope;

  if (isFlagCall(callee, receivers) && inCondition(node)) {
    const flag = flagOf(args[0]);
    if (flag) {
      out.push({ line, symbol, kind: 'guard', detail: flag });
      return;
    }
  }
  if (isNoise('', receivers)) return;

  const strings = args
    .map((arg) => literalOf(arg))
    .filter((value): value is string => typeof value === 'string');
  const named = mentionsTemplate(callee, receivers)
    ? strings.filter(isTemplateName).slice(0, 1)
    : strings.filter(
        (value) => argumentMentionsTemplate(value) && isTemplateName(value),
      );
  for (const template of named)
    out.push({ line, symbol, kind: 'template', detail: template });

  if (scope.inFunction && !isNoise(callee, receivers))
    out.push({ line, symbol, kind: 'call', detail: callee });
}

const DECLARED: Record<string, Declared['kind']> = {
  class_declaration: 'type',
  abstract_class_declaration: 'type',
  enum_declaration: 'type',
  interface_declaration: 'interface',
  function_declaration: 'function',
  generator_function_declaration: 'function',
};

/** What a TypeScript, TSX or JavaScript module shows. */
export function readTypeScript(root: Node): FileFacts {
  const evidence: Fact[] = [];
  const declared: Declared[] = [];
  const docs: Doc[] = [];

  const document = (node: Node, symbol: string) => {
    const text = jsDoc(node);
    if (text) docs.push({ symbol, text });
  };

  const walk = (node: Node, scope: Scope) => {
    for (const child of kids(node)) visit(child, scope);
  };

  const visit = (node: Node, scope: Scope) => {
    switch (node.type) {
      case 'class_declaration':
      case 'abstract_class_declaration':
      case 'class': {
        const name = node.childForFieldName('name')?.text ?? null;
        const exported = !!exportOf(node);
        if (name && exported) {
          declared.push({ name, kind: 'type' });
          document(node, name);
        }
        const body = node.childForFieldName('body');
        if (body)
          walk(body, {
            className: name,
            exportedClass: exported,
            symbol: scope.inFunction ? scope.symbol : name,
            inFunction: scope.inFunction,
          });
        return;
      }
      case 'interface_declaration':
      case 'enum_declaration':
      case 'type_alias_declaration': {
        const name = node.childForFieldName('name')?.text;
        if (name && exportOf(node)) {
          const kind = DECLARED[node.type];
          if (kind) declared.push({ name, kind });
          document(node, name);
        }
        return;
      }
      case 'function_declaration':
      case 'generator_function_declaration': {
        const name = node.childForFieldName('name')?.text ?? null;
        if (name && exportOf(node)) {
          declared.push({ name, kind: 'function' });
          document(node, name);
        }
        walk(node, {
          ...scope,
          symbol: scope.inFunction ? scope.symbol : name,
          inFunction: true,
        });
        return;
      }
      case 'method_definition': {
        const name = node.childForFieldName('name');
        const symbol = scope.inFunction
          ? scope.symbol
          : [scope.className, name?.text].filter(Boolean).join('.') || null;
        const hidden =
          name?.type === 'private_property_identifier' ||
          kids(node).some(
            (child) =>
              child.type === 'accessibility_modifier' &&
              child.text !== 'public',
          );
        if (symbol && scope.exportedClass && !scope.inFunction && !hidden)
          document(node, symbol);
        walk(node, { ...scope, symbol, inFunction: true });
        return;
      }
      case 'public_field_definition': {
        const name = node.childForFieldName('name')?.text;
        const value = node.childForFieldName('value');
        if (value && FUNCTIONS.has(value.type) && !scope.inFunction) {
          const symbol =
            [scope.className, name].filter(Boolean).join('.') || null;
          walk(value, { ...scope, symbol, inFunction: true });
        } else walk(node, scope);
        return;
      }
      case 'lexical_declaration':
      case 'variable_declaration': {
        const exported = !!exportOf(node);
        const first = kids(node).find(
          (child) => child.type === 'variable_declarator',
        );
        const firstName = first?.childForFieldName('name')?.text;
        if (exported && firstName) document(node, firstName);
        for (const declarator of kids(node)) {
          if (declarator.type !== 'variable_declarator') {
            visit(declarator, scope);
            continue;
          }
          declare(declarator, node, exported, scope);
        }
        return;
      }
      case 'arrow_function':
      case 'function_expression':
      case 'function':
      case 'generator_function':
        walk(node, { ...scope, inFunction: true });
        return;
      case 'call_expression':
        call(node, scope, evidence);
        walk(node, scope);
        return;
      default:
        walk(node, scope);
    }
  };

  const declare = (
    declarator: Node,
    statement: Node,
    exported: boolean,
    scope: Scope,
  ) => {
    const nameNode = declarator.childForFieldName('name');
    const name = nameNode?.type === 'identifier' ? nameNode.text : null;
    const value = declarator.childForFieldName('value');
    if (!value) return;
    if (FUNCTIONS.has(value.type)) {
      if (name && exported) declared.push({ name, kind: 'function' });
      walk(value, {
        ...scope,
        symbol: scope.inFunction ? scope.symbol : name,
        inFunction: true,
      });
      return;
    }
    const constant =
      name &&
      topLevel(statement) &&
      statement.type === 'lexical_declaration' &&
      statement.text.startsWith('const')
        ? literalOf(value)
        : undefined;
    const structured = constant !== null && typeof constant === 'object';
    if (
      name &&
      constant !== undefined &&
      (isUpperCase(name) || (exported && structured))
    ) {
      evidence.push({
        line: lineOf(declarator),
        symbol: scope.symbol,
        kind: 'value',
        detail: name,
        value: JSON.stringify(constant),
      });
      return;
    }
    visit(value, scope);
  };

  walk(root, {
    className: null,
    exportedClass: false,
    symbol: null,
    inFunction: false,
  });
  return { evidence: settle(evidence), declared, docs };
}
