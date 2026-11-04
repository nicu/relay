// Config in the repository: JSON (tree-sitter), YAML and `.env` (read here:
// tree-sitter-wasms' YAML grammar needs a scanner web-tree-sitter can't
// load). Each scalar or list of scalars is a `value` at its dotted key path
// and the line its key is on; `appsettings*.json`'s FeatureManagement
// entries are flags, a value each whatever their shape.

import type { Node } from 'web-tree-sitter';
import { settle, unescape, type Fact, type Literal } from './facts';
import { kids, lineOf } from './syntax';

const scalar = (value: Literal | undefined) =>
  value === null || (value !== undefined && typeof value !== 'object');

/** A config value worth keeping: a scalar, or a list of them. */
const kept = (value: Literal | undefined) =>
  scalar(value) || (Array.isArray(value) && value.every(scalar));

const fact = (line: number, path: string, value: Literal): Fact => ({
  line,
  symbol: null,
  kind: 'value',
  detail: path,
  value: JSON.stringify(value),
});

// ── JSON ────────────────────────────────────────────────────────────

function jsonLiteral(node: Node): Literal | undefined {
  switch (node.type) {
    case 'string':
      return unescape(node.text.slice(1, -1));
    case 'number': {
      const value = Number(node.text);
      return Number.isFinite(value) ? value : undefined;
    }
    case 'true':
      return true;
    case 'false':
      return false;
    case 'null':
      return null;
    case 'array': {
      const out: Literal[] = [];
      for (const child of kids(node)) {
        const value = jsonLiteral(child);
        if (value === undefined) return undefined;
        out.push(value);
      }
      return out;
    }
    case 'object': {
      const out: Record<string, Literal> = {};
      for (const pair of kids(node)) {
        const key = pair.childForFieldName('key');
        const value = pair.childForFieldName('value');
        const literal = value && jsonLiteral(value);
        if (pair.type !== 'pair' || !key || literal === undefined)
          return undefined;
        out[unescape(key.text.slice(1, -1))] = literal;
      }
      return out;
    }
    default:
      return undefined;
  }
}

/** A JSON document's values; `flags` reads its FeatureManagement section as flags. */
export function readJson(root: Node, flags: boolean): Fact[] {
  const out: Fact[] = [];
  const visit = (object: Node, path: string[]) => {
    for (const pair of kids(object)) {
      if (pair.type !== 'pair') continue;
      const keyNode = pair.childForFieldName('key');
      const value = pair.childForFieldName('value');
      if (!keyNode || !value) continue;
      const key = unescape(keyNode.text.slice(1, -1));
      const at = [...path, key];
      const line = lineOf(pair);
      if (
        flags &&
        path.length === 1 &&
        path[0].toLowerCase() === 'featuremanagement'
      ) {
        const literal = jsonLiteral(value);
        if (literal !== undefined) out.push(fact(line, at.join('.'), literal));
        continue;
      }
      if (value.type === 'object') {
        visit(value, at);
        continue;
      }
      const literal = jsonLiteral(value);
      if (literal !== undefined && kept(literal))
        out.push(fact(line, at.join('.'), literal));
    }
  };
  const top = kids(root).find((child) => child.type === 'object');
  if (top) visit(top, []);
  return settle(out);
}

// ── YAML ────────────────────────────────────────────────────────────

/** A line without its `#` comment (outside quotes). */
function uncomment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote) {
      if (char === '\\' && quote === '"') i++;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      if (i === 0 || /[\s:[{,-]/.test(line[i - 1])) quote = char;
    } else if (char === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

/** A YAML scalar (core schema): quoted, a boolean, null, a number, or plain text. */
function yamlScalar(raw: string): Literal | undefined {
  let text = raw.trim();
  // Anchors and tags say nothing about the value; an alias isn't one here.
  while (/^[&!]\S*\s/.test(text)) text = text.replace(/^[&!]\S*\s+/, '');
  if (/^[&!]\S*$/.test(text)) text = '';
  if (text.startsWith('*')) return undefined;
  if (/^"(?:[^"\\]|\\.)*"$/.test(text)) return unescape(text.slice(1, -1));
  if (/^'(?:[^']|'')*'$/.test(text))
    return text.slice(1, -1).replace(/''/g, "'");
  if (text === '' || /^(null|Null|NULL|~)$/.test(text)) return null;
  if (/^(true|True|TRUE)$/.test(text)) return true;
  if (/^(false|False|FALSE)$/.test(text)) return false;
  if (/^[-+]?\d+$/.test(text)) return Number(text);
  if (/^0x[0-9a-fA-F]+$/.test(text)) return Number(text);
  if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(text))
    return Number(text);
  return text;
}

/** `a, "b, c", d` split at top-level commas; undefined when something nests. */
function flowItems(inner: string): string[] | undefined {
  const out: string[] = [];
  let quote: string | null = null;
  let current = '';
  for (let i = 0; i < inner.length; i++) {
    const char = inner[i];
    if (quote) {
      if (char === '\\' && quote === '"') {
        current += char + (inner[i + 1] ?? '');
        i++;
        continue;
      }
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '[' || char === '{') return undefined;
    else if (char === ',') {
      out.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

const KEY =
  /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#'"[\]{},&*!|>%@`-][^#]*?|-[^\s#][^#]*?)\s*:(?:\s+(.*))?$/;

const keyText = (raw: string) => {
  const value = yamlScalar(raw);
  return typeof value === 'string' ? value : String(raw);
};

interface Open {
  path: string[];
  line: number;
  indent: number;
  items: Literal[];
  /** A list item that isn't a scalar: the list isn't kept. */
  complex: boolean;
}

/**
 * A YAML document's values: block mappings, block and flow lists of
 * scalars, flow mappings of scalars, and `|` / `>` block scalars. Lists
 * of mappings and anything nested in a list are skipped.
 */
export function readYaml(text: string): Fact[] {
  const lines = text.split(/\r?\n/);
  const out: Fact[] = [];
  let stack: { indent: number; path: string[] }[] = [];
  let open: Open | null = null;
  /** Lines deeper than this belong to a skipped list item. */
  let skip: number | null = null;
  let block: {
    path: string[];
    line: number;
    indent: number;
    style: string;
    lines: string[];
  } | null = null;

  const emit = (line: number, path: string[], value: Literal) =>
    out.push(fact(line, path.join('.'), value));

  const close = () => {
    if (open && !open.complex)
      emit(open.line, open.path, open.items.length ? open.items : null);
    open = null;
  };

  const finishBlock = () => {
    if (!block) return;
    const { lines: body, style } = block;
    while (body.length && !body[body.length - 1].trim()) body.pop();
    const depth = Math.min(
      ...body.filter((line) => line.trim()).map((line) => line.search(/\S/)),
    );
    const dedented = body.map((line) =>
      line.slice(Number.isFinite(depth) ? depth : 0),
    );
    const keepEnd = !style.includes('-');
    const value = style.startsWith('>')
      ? dedented
          .join('\n')
          .replace(/([^\n])\n(?=[^\n])/g, '$1 ')
          .replace(/\n\n/g, '\n')
      : dedented.join('\n');
    emit(block.line, block.path, keepEnd && value ? `${value}\n` : value);
    block = null;
  };

  /** A key's value: a scalar, a flow list or a flow mapping; empty opens it. */
  const valueAt = (
    path: string[],
    line: number,
    indent: number,
    raw: string,
  ) => {
    const value = raw.trim();
    if (!value) {
      open = { path, line, indent, items: [], complex: false };
      stack.push({ indent, path });
      return;
    }
    if (/^[|>][-+0-9]*$/.test(value)) {
      block = { path, line, indent, style: value, lines: [] };
      return;
    }
    if (value.startsWith('[') && value.endsWith(']')) {
      const items = flowItems(value.slice(1, -1));
      const literals = items?.map(yamlScalar);
      if (literals && literals.every((one) => one !== undefined))
        emit(line, path, literals as Literal[]);
      return;
    }
    if (value.startsWith('{') && value.endsWith('}')) {
      for (const item of flowItems(value.slice(1, -1)) ?? []) {
        const pair = KEY.exec(item);
        const literal = pair ? yamlScalar(pair[2] ?? '') : undefined;
        if (pair && literal !== undefined)
          emit(line, [...path, keyText(pair[1])], literal);
      }
      return;
    }
    const literal = yamlScalar(value);
    if (literal !== undefined) emit(line, path, literal);
  };

  lines.forEach((rawLine, index) => {
    const line = index + 1;
    const indent = rawLine.search(/\S/);
    if (block) {
      if (indent < 0 || indent > block.indent) {
        block.lines.push(rawLine);
        return;
      }
      finishBlock();
    }
    const content = uncomment(rawLine).trimEnd();
    if (!content.trim()) return;
    if (/^(---|\.\.\.)(\s|$)/.test(content)) {
      close();
      stack = [];
      skip = null;
      return;
    }
    if (skip !== null && indent > skip) return;
    skip = null;
    const body = content.trim();

    const item = /^-(?:\s+(.*))?$/.exec(body);
    if (item) {
      if (!open || indent < open.indent) return;
      const value = (item[1] ?? '').trim();
      const literal =
        value && !KEY.test(value) && !value.startsWith('- ')
          ? value.startsWith('[') || value.startsWith('{')
            ? undefined
            : yamlScalar(value)
          : undefined;
      if (literal === undefined) {
        open.complex = true;
        skip = indent;
      } else open.items.push(literal);
      return;
    }

    const pair = KEY.exec(body);
    if (!pair) return;
    if (open && indent <= open.indent) close();
    else if (open) open = null; // It has children: a mapping, not a value.
    while (stack.length && stack[stack.length - 1].indent >= indent)
      stack.pop();
    const path = [...(stack[stack.length - 1]?.path ?? []), keyText(pair[1])];
    valueAt(path, line, indent, pair[2] ?? '');
  });
  finishBlock();
  close();
  return settle(out);
}

// ── .env ────────────────────────────────────────────────────────────

/** A `.env` file's keys, each a string value. */
export function readEnv(text: string): Fact[] {
  const lines = text.split(/\r?\n/);
  const out: Fact[] = [];
  for (let i = 0; i < lines.length; i++) {
    const match =
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(lines[i]);
    if (!match) continue;
    const [, key, rest] = match;
    const quote = rest[0];
    let value: string;
    if (quote === '"' || quote === "'" || quote === '`') {
      // A quoted value may run over lines until its closing quote.
      let raw = rest.slice(1);
      let end = raw.search(new RegExp(`(?<!\\\\)${quote}`));
      let j = i;
      while (end < 0 && j + 1 < lines.length) {
        raw += `\n${lines[++j]}`;
        end = raw.search(new RegExp(`(?<!\\\\)${quote}`));
      }
      raw = end < 0 ? raw : raw.slice(0, end);
      value = quote === '"' ? unescape(raw) : raw;
      out.push(fact(i + 1, key, value));
      i = j;
      continue;
    }
    value = rest.replace(/\s+#.*$/, '').trim();
    out.push(fact(i + 1, key, value));
  }
  return settle(out);
}
