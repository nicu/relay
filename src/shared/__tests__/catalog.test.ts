// @vitest-environment node
// The catalog's coherence (docs/commands.md): every main command can be
// reached, every key works where it's bound, and keys are shared only on
// purpose. Today's drift is listed with the overhaul phase that ends it, so
// these pass now and fail on anything new (docs/plans/overhaul.md, Phase 1).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { COMMANDS, type CommandId } from '../commands';
import {
  BOARD_KEYS,
  CALENDAR_KEYS,
  ENTITY_LIST_KEYS,
  INBOX_LIST_KEYS,
  KEYMAP,
  LIST_KEYS,
  mayShareKey,
  PEOPLE_KEYS,
  sameBinding,
  SHOWN_ISSUE_KEYS,
  THREAD_KEYS,
  TRIAGE_KEYS,
  WEEK_KEYS,
} from '../keymap';
import { bindingClash } from '../shortcut-editor';

/**
 * Main commands nothing runs by id on purpose, and why: they're reached
 * another way than a palette row, a key, a menu, a click, a setting or an
 * MCP tool.
 */
const INTERNAL_COMMANDS: Partial<Record<CommandId, string>> = {
  'demo.seed':
    'e2e specs seed demo data through it (registered in demo mode only)',
};

/** Main commands nothing runs today. TODO(Phase 9): delete them. */
const DEAD_COMMANDS: Partial<Record<CommandId, string>> = {
  'playbooks.save': 'Phase 9: nothing runs it, and it bypasses undo',
  'handover.post': 'Phase 9: nothing runs it',
  'mcp.revealToken': 'Phase 9: nothing runs it',
  'timer.discard': 'Phase 9: nothing runs it',
};

const SRC = path.resolve(__dirname, '../..');

const sources = () =>
  readdirSync(SRC, { recursive: true })
    .map(String)
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !file.endsWith('.d.ts') &&
        !file.includes('__tests__') &&
        !file.startsWith(`test${path.sep}`) &&
        file !== path.join('shared', 'commands.ts'),
    );

/** `commands.handle('id', …)`: where a command is answered, not run. */
const isHandler = (node: ts.StringLiteralLike) => {
  const call = node.parent;
  return (
    ts.isCallExpression(call) &&
    call.arguments[0] === node &&
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === 'handle'
  );
};

/** Every command id the code names outside the catalog and its handlers. */
function namedCommandIds() {
  const named = new Set<string>();
  for (const file of sources()) {
    const text = readFileSync(path.join(SRC, file), 'utf8');
    if (!text.includes('.')) continue;
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const walk = (node: ts.Node) => {
      if (
        (ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node)) &&
        node.text in COMMANDS &&
        !isHandler(node)
      ) {
        named.add(node.text);
      }
      ts.forEachChild(node, walk);
    };
    walk(tree);
  }
  return named;
}

describe('the command catalog', () => {
  const ids = Object.keys(COMMANDS) as CommandId[];
  const named = namedCommandIds();
  const reached = (id: CommandId) =>
    !!COMMANDS[id].palette || !!KEYMAP[id] || named.has(id);

  it('reaches every main command: a palette row, a key, or a caller by id', () => {
    const unreached = ids.filter(
      (id) =>
        COMMANDS[id].host === 'main' &&
        !reached(id) &&
        !(id in INTERNAL_COMMANDS) &&
        !(id in DEAD_COMMANDS),
    );
    expect(unreached).toEqual([]);
  });

  it('lists only commands that are still unreached', () => {
    const listed = [
      ...Object.keys(INTERNAL_COMMANDS),
      ...Object.keys(DEAD_COMMANDS),
    ] as CommandId[];
    expect(listed.filter((id) => !(id in COMMANDS) || reached(id))).toEqual([]);
  });
});

/** Every view's own keys: a key without Mod works only in one of these. */
const VIEW_KEY_LISTS = [
  LIST_KEYS,
  BOARD_KEYS,
  TRIAGE_KEYS,
  PEOPLE_KEYS,
  THREAD_KEYS,
  SHOWN_ISSUE_KEYS,
  INBOX_LIST_KEYS,
  WEEK_KEYS,
  CALENDAR_KEYS,
  ENTITY_LIST_KEYS,
];

/** Bindings without Mod outside every view's keys, today. */
const UNVIEWED_KEYS: Partial<Record<CommandId, string>> = {};

/**
 * Pairs bound to the same keys outside SHARED_KEYS, today: each in its own
 * view (a list's, the Timesheet's), so they don't clash, but they aren't
 * declared. TODO(Phase 9): declare them with the shortcut grammar's fix.
 */
const UNDECLARED_SHARED_KEYS: readonly (readonly [CommandId, CommandId])[] = [
  ['issue.changeAssignee', 'timesheet.acceptDrafts'],
  ['issue.assignToMe', 'timesheet.acceptAllDrafts'],
  ['inbox.clearRead', 'timesheet.discardAllDrafts'],
  ['inbox.done', 'week.showDay'],
];

describe('the keymap', () => {
  const bound = Object.entries(KEYMAP) as [CommandId, string][];

  it('puts every binding without Mod in a view’s keys', () => {
    const stray = bound
      .filter(([, binding]) => !binding.split('+').includes('Mod'))
      .map(([id]) => id)
      .filter(
        (id) =>
          !VIEW_KEY_LISTS.some((keys) => keys.includes(id)) &&
          !(id in UNVIEWED_KEYS),
      );
    expect(stray).toEqual([]);
    expect(
      Object.keys(UNVIEWED_KEYS).filter((id) =>
        VIEW_KEY_LISTS.some((keys) => keys.includes(id as CommandId)),
      ),
    ).toEqual([]);
  });

  it('never binds two commands of one scope to the same keys', () => {
    const clashes = bound
      .map(([id, binding]) => [id, bindingClash(KEYMAP, id, binding)] as const)
      .filter(([, other]) => other !== undefined)
      .map(([id, other]) => `${id} ${KEYMAP[id]} ${other}`);
    expect(clashes).toEqual([]);
  });

  it('declares every binding two commands share in SHARED_KEYS', () => {
    const known = (a: CommandId, b: CommandId) =>
      UNDECLARED_SHARED_KEYS.some(
        ([x, y]) => (x === a && y === b) || (x === b && y === a),
      );
    const shared = bound.flatMap(([id, binding], index) =>
      bound
        .slice(index + 1)
        .filter(
          ([other, theirs]) =>
            sameBinding(binding, theirs) &&
            !mayShareKey(id, other) &&
            !known(id, other),
        )
        .map(([other]) => `${id} ${other} ${binding}`),
    );
    expect(shared).toEqual([]);
  });

  it('lists only undeclared pairs that still share a binding', () => {
    expect(
      UNDECLARED_SHARED_KEYS.filter(
        ([a, b]) =>
          !KEYMAP[a] ||
          !KEYMAP[b] ||
          !sameBinding(KEYMAP[a], KEYMAP[b]) ||
          mayShareKey(a, b),
      ),
    ).toEqual([]);
  });
});
