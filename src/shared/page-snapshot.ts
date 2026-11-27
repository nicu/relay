// A page as an agent reads it (docs/plans/browser-bridge.md › Interaction):
// Chrome's accessibility tree (`Accessibility.getFullAXTree`) as an outline,
// a line per element that means something, each with the ref an action
// names (`[ref=12]`: its backend DOM node). Pure, so the extension and the
// tests build the same outline.

import { SNAPSHOT_MAX } from './browser';

/** What the outline reads of an accessibility node. */
export interface AxNode {
  nodeId: string;
  ignored?: boolean;
  role?: { value?: unknown };
  name?: { value?: unknown };
  value?: { value?: unknown };
  childIds?: string[];
  parentId?: string;
  backendDOMNodeId?: number;
  properties?: { name: string; value?: { value?: unknown } }[];
}

/** Roles that only group: their children stand in their place. */
const GROUPING = new Set([
  'generic',
  'none',
  'presentation',
  'GenericContainer',
  'InlineTextBox',
  'LineBreak',
  'RootWebArea',
]);

/** States worth saying on a line: `checked`, `expanded`, `disabled`. */
const STATES = [
  'checked',
  'selected',
  'expanded',
  'pressed',
  'disabled',
  'focused',
  'required',
];

const textOf = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

const quoted = (text: string) =>
  `"${text.length > 120 ? `${text.slice(0, 117)}…` : text}"`;

/** One element's line, without its indent; none for one that only groups. */
function lineOf(node: AxNode): string | null {
  const role = textOf(node.role?.value);
  const name = textOf(node.name?.value);
  if (!role || GROUPING.has(role)) return null;
  if (role === 'StaticText') return name ? `- text ${quoted(name)}` : null;
  const value = textOf(node.value?.value);
  const states = (node.properties ?? [])
    .filter((p) => STATES.includes(p.name) && p.value?.value === true)
    .map((p) => p.name);
  const ref = node.backendDOMNodeId;
  return [
    `- ${role}`,
    ...(name ? [quoted(name)] : []),
    ...(value && value !== name ? [`= ${quoted(value)}`] : []),
    ...(states.length ? [`(${states.join(', ')})`] : []),
    ...(ref !== undefined ? [`[ref=${ref}]`] : []),
  ].join(' ');
}

/**
 * The tree as an outline, two spaces per level of what means something
 * (a grouping element's children take its place), at most `max`
 * characters; `cut` when there was more.
 */
export function axOutline(
  nodes: readonly AxNode[],
  max = SNAPSHOT_MAX,
): { outline: string; cut: boolean } {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const children = new Set(nodes.flatMap((node) => node.childIds ?? []));
  const roots = nodes.filter((node) => !children.has(node.nodeId));
  const lines: string[] = [];
  let length = 0;
  let cut = false;
  const walk = (node: AxNode, depth: number) => {
    if (cut) return;
    const line = node.ignored ? null : lineOf(node);
    if (line) {
      const indented = `${'  '.repeat(depth)}${line}`;
      if (length + indented.length + 1 > max) {
        cut = true;
        return;
      }
      lines.push(indented);
      length += indented.length + 1;
    }
    for (const id of node.childIds ?? []) {
      const child = byId.get(id);
      if (child) walk(child, line ? depth + 1 : depth);
    }
  };
  for (const root of roots) walk(root, 0);
  return { outline: lines.join('\n'), cut };
}

/** A key a `key` action names, as the debugger dispatches it. */
export interface KeyStroke {
  key: string;
  code: string;
  keyCode: number;
  text?: string;
}

const KEYS: Record<string, Omit<KeyStroke, 'key'>> = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  PageDown: { code: 'PageDown', keyCode: 34 },
  Space: { code: 'Space', keyCode: 32, text: ' ' },
};

/** The stroke for a key's name (`Enter`, `ArrowDown`, `a`); null for one it doesn't know. */
export function keyStroke(name: string): KeyStroke | null {
  const known = KEYS[name];
  if (known) return { key: name === 'Space' ? ' ' : name, ...known };
  if (name.length === 1) {
    const upper = name.toUpperCase();
    return {
      key: name,
      code: /[a-z]/i.test(name)
        ? `Key${upper}`
        : /\d/.test(name)
          ? `Digit${name}`
          : '',
      keyCode: upper.charCodeAt(0),
      text: name,
    };
  }
  return null;
}

/** The key names a `key` action takes. */
export const KEY_NAMES = Object.keys(KEYS);
