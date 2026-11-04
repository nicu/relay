// Small helpers over tree-sitter's nodes that both language readers use.

import type { Node } from 'web-tree-sitter';

/** A node's named children, without comments. */
export const kids = (node: Node): Node[] =>
  node.namedChildren.filter(
    (child): child is Node => !!child && child.type !== 'comment',
  );

/** 1-based line of a node's start. */
export const lineOf = (node: Node) => node.startPosition.row + 1;

/** A binary expression's operator: `&&`, `===`. */
export function operatorOf(node: Node): string | undefined {
  const field = node.childForFieldName('operator');
  if (field) return field.type;
  return node.children.find((child) => child && !child.isNamed)?.type;
}

const WRAPPERS = new Set([
  'parenthesized_expression',
  'await_expression',
  'non_null_expression',
  'unary_expression',
  'prefix_unary_expression',
]);

const COMPARISONS = new Set(['==', '!=', '===', '!==']);
const LOGICAL = new Set(['&&', '||']);

const CONDITIONAL = new Set([
  'if_statement',
  'while_statement',
  'do_statement',
  'ternary_expression',
  'conditional_expression',
]);

/**
 * Whether an expression decides a branch: it's an `if`'s, a loop's or a
 * ternary's condition, or a side of `&&` or `||`, through parentheses,
 * `await`, `!` and comparisons.
 */
export function inCondition(node: Node): boolean {
  let at = node;
  let logical = false;
  for (;;) {
    const parent = at.parent;
    if (!parent) return logical;
    if (WRAPPERS.has(parent.type)) {
      const operator = operatorOf(parent);
      if (
        (parent.type === 'unary_expression' ||
          parent.type === 'prefix_unary_expression') &&
        operator !== '!'
      )
        return logical;
      at = parent;
      continue;
    }
    if (parent.type === 'binary_expression') {
      const operator = operatorOf(parent) ?? '';
      if (LOGICAL.has(operator)) logical = true;
      else if (!COMPARISONS.has(operator)) return logical;
      at = parent;
      continue;
    }
    if (CONDITIONAL.has(parent.type))
      return parent.childForFieldName('condition')?.id === at.id || logical;
    return logical;
  }
}

/** A comment's lines without its markers, paragraphs joined, whitespace collapsed. */
export function paragraphs(lines: readonly string[]): string {
  const out: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    const text = line.trim();
    if (text) current.push(text);
    else if (current.length) {
      out.push(current.join(' '));
      current = [];
    }
  }
  if (current.length) out.push(current.join(' '));
  return out
    .map((one) => one.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}
