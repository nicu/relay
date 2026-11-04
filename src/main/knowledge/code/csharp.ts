// C#: what public types and members are called, which calls methods make,
// which `const` and `static readonly` fields hold literals, which branches
// and members check a flag (Microsoft.FeatureManagement, LaunchDarkly, the
// team's own wrappers) and which templates are sent.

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
  className: string | null;
  /** Whether the enclosing type is public, for its members. */
  publicType: boolean;
  symbol: string | null;
  inFunction: boolean;
}

const TYPES: Record<string, Declared['kind']> = {
  class_declaration: 'type',
  struct_declaration: 'type',
  record_declaration: 'type',
  record_struct_declaration: 'type',
  enum_declaration: 'type',
  interface_declaration: 'interface',
};

const MEMBERS = new Set([
  'method_declaration',
  'constructor_declaration',
  'property_declaration',
  'local_function_statement',
  'operator_declaration',
  'conversion_operator_declaration',
  'indexer_declaration',
  'destructor_declaration',
]);

const modifiers = (node: Node) =>
  new Set(
    kids(node)
      .filter((child) => child.type === 'modifier')
      .map((child) => child.text),
  );

const nameOf = (node: Node | null): string | null => {
  if (!node) return null;
  if (node.type === 'identifier') return node.text;
  if (node.type === 'generic_name')
    return (
      kids(node).find((child) => child.type === 'identifier')?.text ?? null
    );
  const field = node.childForFieldName('name');
  if (field) return nameOf(field);
  return kids(node).find((child) => child.type === 'identifier')?.text ?? null;
};

/** The `///` comment right before a declaration, as its summary and remarks' text. */
function xmlDoc(node: Node): string | null {
  const lines: string[] = [];
  let row = node.startPosition.row;
  for (
    let comment = node.previousNamedSibling;
    comment?.type === 'comment' &&
    comment.text.startsWith('///') &&
    row - comment.endPosition.row <= 1;
    comment = comment.previousNamedSibling
  ) {
    lines.unshift(comment.text.replace(/^\/\/\/ ?/, ''));
    row = comment.startPosition.row;
  }
  if (!lines.length) return null;
  const xml = lines.join('\n');
  const sections = [
    ...xml.matchAll(/<(summary|remarks)>([\s\S]*?)<\/\1>/g),
  ].map((match) => match[2]);
  const body = (sections.length ? sections.join('\n\n') : xml)
    .replace(/<see\s+cref="(?:\w:)?([^"(]*)[^"]*"\s*\/>/g, (_, cref: string) =>
      cref.split('.').pop()!,
    )
    .replace(
      /<(?:see|paramref|typeparamref)\s+(?:langword|name)="([^"]*)"\s*\/>/g,
      '$1',
    )
    .replace(/<\/?para\s*\/?>/g, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
  return paragraphs(body.split('\n')) || null;
}

function numberOf(text: string): number | undefined {
  const clean = text.replace(/_/g, '');
  const value = Number(
    /^0[xXbB]/.test(clean)
      ? clean.replace(/[uUlL]+$/, '')
      : clean.replace(/[uUlLfFdDmM]+$/, ''),
  );
  return Number.isFinite(value) ? value : undefined;
}

/** The elements of an initializer, as literals. */
function elementsOf(node: Node): Literal[] | undefined {
  const out: Literal[] = [];
  for (const child of kids(node)) {
    const value = literalOf(child);
    if (value === undefined) return undefined;
    out.push(value);
  }
  return out;
}

/** A literal's value, or undefined when any part of it isn't literal. */
export function literalOf(node: Node): Literal | undefined {
  switch (node.type) {
    case 'string_literal':
      return unescape(node.text.replace(/^"|"$/g, ''));
    case 'verbatim_string_literal':
      return node.text.slice(2, -1).replace(/""/g, '"');
    case 'character_literal':
      return unescape(node.text.slice(1, -1));
    case 'integer_literal':
    case 'real_literal':
      return numberOf(node.text);
    case 'boolean_literal':
      return node.text === 'true';
    case 'null_literal':
      return null;
    case 'prefix_unary_expression': {
      const inner = kids(node)[0];
      const value = inner && literalOf(inner);
      return node.text.startsWith('-') && typeof value === 'number'
        ? -value
        : undefined;
    }
    case 'parenthesized_expression': {
      const inner = kids(node)[0];
      return inner ? literalOf(inner) : undefined;
    }
    case 'initializer_expression':
    case 'collection_expression':
      return elementsOf(node);
    case 'implicit_array_creation_expression':
    case 'array_creation_expression':
    case 'object_creation_expression': {
      const initializer = kids(node).find(
        (child) => child.type === 'initializer_expression',
      );
      return initializer ? elementsOf(initializer) : undefined;
    }
    default:
      return undefined;
  }
}

/** The names a callee is reached through: `_mail.Render` → _mail. */
function receiversOf(node: Node | null): string[] {
  if (!node) return [];
  switch (node.type) {
    case 'identifier':
      return [node.text];
    case 'generic_name':
      return [nameOf(node) ?? ''].filter(Boolean);
    case 'member_access_expression':
      return [
        ...receiversOf(node.childForFieldName('expression')),
        nameOf(node.childForFieldName('name')) ?? '',
      ].filter(Boolean);
    case 'invocation_expression':
      return receiversOf(node.childForFieldName('function'));
    case 'conditional_access_expression': {
      const binding = kids(node).find(
        (child) => child.type === 'member_binding_expression',
      );
      return [
        ...receiversOf(node.childForFieldName('condition')),
        nameOf(binding ?? null) ?? '',
      ].filter(Boolean);
    }
    case 'parenthesized_expression':
    case 'await_expression':
      return receiversOf(kids(node)[0] ?? null);
    default:
      return [];
  }
}

/** A call's or attribute's arguments, as expressions. */
const argumentsOf = (list: Node | null | undefined): Node[] =>
  list
    ? kids(list).flatMap((argument) => {
        const parts = kids(argument).filter(
          (part) => part.type !== 'name_colon' && part.type !== 'name_equals',
        );
        return parts.length ? [parts[parts.length - 1]] : [];
      })
    : [];

/** A flag's name: a string, `nameof(Flags.X)`, an UPPER_CASE or `Flags.X` constant. */
function flagOf(node: Node | undefined): string | null {
  if (!node) return null;
  const value = literalOf(node);
  if (typeof value === 'string') return value || null;
  if (
    node.type === 'invocation_expression' &&
    node.childForFieldName('function')?.text === 'nameof'
  ) {
    const names = receiversOf(
      argumentsOf(node.childForFieldName('arguments'))[0] ?? null,
    );
    return names[names.length - 1] ?? null;
  }
  if (node.type === 'identifier' && isUpperCase(node.text)) return node.text;
  if (node.type === 'member_access_expression') {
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

/** `[FeatureGate("x")]` on a type or member: its flags. */
function featureGates(node: Node): { line: number; flag: string }[] {
  return kids(node)
    .filter((child) => child.type === 'attribute_list')
    .flatMap(kids)
    .filter((attribute) =>
      /(^|\.)FeatureGate(Attribute)?$/.test(
        attribute.childForFieldName('name')?.text ?? '',
      ),
    )
    .flatMap((attribute) =>
      argumentsOf(
        kids(attribute).find(
          (child) => child.type === 'attribute_argument_list',
        ),
      ).flatMap((argument) => {
        const flag = flagOf(argument);
        return flag ? [{ line: lineOf(attribute), flag }] : [];
      }),
    );
}

function call(node: Node, scope: Scope, out: Fact[]) {
  const fn = node.childForFieldName('function');
  if (!fn) return;
  let callee: string | null;
  let receivers: string[];
  if (fn.type === 'identifier' || fn.type === 'generic_name') {
    callee = nameOf(fn);
    receivers = [];
  } else if (
    fn.type === 'member_access_expression' ||
    fn.type === 'conditional_access_expression'
  ) {
    const names = receiversOf(fn);
    callee = names.pop() ?? null;
    receivers = names;
  } else return;
  if (!callee || callee === 'nameof') return;
  const args = argumentsOf(node.childForFieldName('arguments'));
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

/** What a C# file shows. */
export function readCSharp(root: Node): FileFacts {
  const evidence: Fact[] = [];
  const declared: Declared[] = [];
  const docs: Doc[] = [];

  const document = (node: Node, symbol: string) => {
    const text = xmlDoc(node);
    if (text) docs.push({ symbol, text });
  };

  const gates = (node: Node, symbol: string | null) => {
    for (const { line, flag } of featureGates(node))
      evidence.push({ line, symbol, kind: 'guard', detail: flag });
  };

  const walk = (node: Node, scope: Scope) => {
    for (const child of kids(node)) visit(child, scope);
  };

  const visit = (node: Node, scope: Scope) => {
    const typeKind = TYPES[node.type];
    if (typeKind) {
      const name = nameOf(node.childForFieldName('name'));
      const isPublic = modifiers(node).has('public');
      if (name && isPublic) {
        declared.push({ name, kind: typeKind });
        document(node, name);
      }
      gates(node, name);
      const body = node.childForFieldName('body');
      if (body)
        walk(body, {
          className: name,
          publicType: isPublic,
          symbol: name,
          inFunction: false,
        });
      return;
    }
    if (MEMBERS.has(node.type)) {
      const name =
        node.type === 'constructor_declaration'
          ? scope.className
          : nameOf(node.childForFieldName('name'));
      const symbol = scope.inFunction
        ? scope.symbol
        : [scope.className, name].filter(Boolean).join('.') || null;
      if (!scope.inFunction && symbol) {
        const isPublic = modifiers(node).has('public') && scope.publicType;
        if (isPublic && name) {
          if (node.type === 'method_declaration')
            declared.push({ name, kind: 'function' });
          if (
            node.type === 'method_declaration' ||
            node.type === 'property_declaration'
          )
            document(node, symbol);
        }
        gates(node, symbol);
      }
      walk(node, { ...scope, symbol, inFunction: true });
      return;
    }
    switch (node.type) {
      case 'field_declaration': {
        const flags = modifiers(node);
        const constant =
          flags.has('const') || (flags.has('static') && flags.has('readonly'));
        const declaration = kids(node).find(
          (child) => child.type === 'variable_declaration',
        );
        if (!constant || !declaration) return walk(node, scope);
        for (const declarator of kids(declaration)) {
          if (declarator.type !== 'variable_declarator') continue;
          const name = nameOf(declarator);
          const clause = kids(declarator).find(
            (child) => child.type === 'equals_value_clause',
          );
          const value = clause && kids(clause)[0];
          const literal = value ? literalOf(value) : undefined;
          if (name && literal !== undefined)
            evidence.push({
              line: lineOf(declarator),
              symbol: scope.symbol,
              kind: 'value',
              detail: name,
              value: JSON.stringify(literal),
            });
          else if (value) visit(value, scope);
        }
        return;
      }
      case 'lambda_expression':
      case 'anonymous_method_expression':
        return walk(node, { ...scope, inFunction: true });
      case 'invocation_expression':
        call(node, scope, evidence);
        return walk(node, scope);
      case 'attribute_list':
        return;
      default:
        return walk(node, scope);
    }
  };

  walk(root, {
    className: null,
    publicType: false,
    symbol: null,
    inFunction: false,
  });
  return { evidence: settle(evidence), declared, docs };
}
