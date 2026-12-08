// The internal docs' reference lists (docs/plans/foundations.md › Phase 7),
// made from the definitions themselves: commands, queries and mutations,
// stores, settings rows and MCP tools. `npm run docs:reference` writes them
// to docs/reference/; `npm run lint` fails when one is stale. The prose
// docs keep the rules and the reasons, and link here for the lists. Run by
// scripts/docs-reference.mjs through Vite's module runner, as TypeScript.

import {
  allows,
  LEFT_OUT_REASONS,
  type LeftOut,
} from '../../src/shared/access';
import { COMMANDS, type CommandId } from '../../src/shared/commands';
import { MUTATION_DEFINITIONS } from '../../src/shared/data/mutations';
import { QUERY_DEFINITIONS } from '../../src/shared/data/queries';
import { KEYMAP } from '../../src/shared/keymap';
import { COMMAND_EFFECTS, COMMAND_LEFT_OUT } from '../../src/shared/reach';
import { PAGE_NAMES } from '../../src/shared/pages';
import {
  isSettingsPageId,
  settingsSection,
  SETTINGS_NAV,
  type SettingControl,
} from '../../src/shared/settings';
import { STORE_IDS } from '../../src/shared/stores';
import { TOOLSETS } from '../../src/shared/toolsets';
import { createMcpToolset, type McpToolDeps } from '../../src/main/mcp/tools';
import type { McpToolDef } from '../../src/main/mcp/types';

/** Text for a Markdown table cell. */
const cell = (text: string) =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\s*\n+\s*/g, ' ');

const code = (text: string) => `\`${text}\``;

const table = (head: string[], rows: string[][]) => [
  `| ${head.join(' | ')} |`,
  `| ${head.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
];

const MADE = (what: string) =>
  `${what} Made from the definitions by \`npm run docs:reference\`; never edited by hand (\`npm run lint\` fails when it's stale).`;

const page = (title: string, intro: string, body: string[]) =>
  [`# ${title}`, '', MADE(intro), ...body, ''].join('\n');

/** A left-out reason, as a cell: its name. */
const leftOut = (reason: LeftOut) => `left out: ${reason}`;

// ── Commands ───────────────────────────────────────────────────────────

/** A command's group: the part of its id before the first dot. */
const groupOf = (id: string) => id.split('.')[0];

function commands() {
  const ids = (Object.keys(COMMANDS) as CommandId[]).sort();
  const groups = [...new Set(ids.map(groupOf))];
  const body: string[] = [];
  for (const group of groups) {
    body.push('', `## ${group}`, '');
    body.push(
      ...table(
        ['command', 'host', 'outside callers', 'keys', 'title'],
        ids
          .filter((id) => groupOf(id) === group)
          .map((id) => {
            const spec = COMMANDS[id];
            const effect = COMMAND_EFFECTS[id];
            const out = COMMAND_LEFT_OUT[id];
            const keys = KEYMAP[id];
            return [
              code(id),
              spec.host,
              effect
                ? [effect, out && leftOut(out)].filter(Boolean).join(', ')
                : 'no',
              keys ? code(keys) : '',
              spec.title ?? '',
            ];
          }),
      ),
    );
  }
  return page(
    'Commands',
    `Every command (docs/commands.md), by the part of its id before the dot: where it runs, whether a caller outside Relay's windows (MCP, a plugin) may run it and by which effect (docs/security.md › Access), and its default shortcut.`,
    body,
  );
}

// ── Queries and mutations ──────────────────────────────────────────────

function data() {
  const queries = Object.entries(QUERY_DEFINITIONS).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const mutations = Object.entries(MUTATION_DEFINITIONS).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return page(
    'Queries and mutations',
    'Every query and mutation (docs/data-layer.md): what an outside caller may do with it, the tables a query reads (a window reads it again when one is written), and whether the read worker answers it.',
    [
      '',
      '## Queries',
      '',
      ...table(
        ['query', 'access', 'reads', 'read worker'],
        queries.map(([name, definition]) => [
          code(name),
          definition.access === 'read'
            ? 'read'
            : leftOut(definition.access as LeftOut),
          definition.reads.map((source) => code(String(source))).join(', '),
          definition.worker ? 'yes' : '',
        ]),
      ),
      '',
      '## Mutations',
      '',
      ...table(
        ['mutation', 'effect', 'outside callers'],
        mutations.map(([name, { access }]) =>
          typeof access === 'string'
            ? [code(name), access, 'yes']
            : [code(name), access.effect, leftOut(access.leftOut)],
        ),
      ),
    ],
  );
}

// ── Stores ─────────────────────────────────────────────────────────────

function stores() {
  return page(
    'Stores',
    'Every store (docs/commands.md › Stores): main owns each value, windows read it with `useStore`. Their value types are `StoreValues` in `src/shared/stores.ts`.',
    ['', ...[...STORE_IDS].sort().map((id) => `- ${code(id)}`)],
  );
}

// ── Settings ───────────────────────────────────────────────────────────

/** The preference a row sets, when it sets one. */
const prefOf = (control: SettingControl) =>
  'pref' in control && control.pref ? code(control.pref) : '';

function settings() {
  const body: string[] = [];
  for (const nav of SETTINGS_NAV) {
    body.push('', `## ${nav.name}`);
    for (const id of nav.items) {
      // A page that lives in Settings: its own list, no rows here.
      if (isSettingsPageId(id)) {
        body.push('', `### ${PAGE_NAMES[id].title} (${code(id)})`, '');
        body.push('Its own page, shown with the settings sidebar.');
        continue;
      }
      const section = settingsSection(id);
      if (!section) continue;
      body.push('', `### ${section.title} (${code(id)})`, '');
      body.push(
        ...table(
          ['row', 'label', 'control', 'preference', 'shown when'],
          section.groups.flatMap((group) =>
            group.rows.map((row) => [
              code(row.id),
              `${group.title} › ${row.label}`,
              row.control.type,
              prefOf(row.control),
              row.shownWhen ? code(JSON.stringify(row.shownWhen)) : '',
            ]),
          ),
        ),
      );
    }
  }
  return page(
    'Settings rows',
    'Every row of the Settings window (docs/settings.md), section by section, as `SETTINGS_NAV` orders them.',
    body,
  );
}

// ── MCP tools ──────────────────────────────────────────────────────────

/** Never called: only the tools' definitions are read. */
const unused = (): never => {
  throw new Error('An MCP tool ran while its reference was being made.');
};
const ANY = new Proxy(unused, { get: () => ANY }) as never;

/** The app's MCP tools (a plugin's come and go with it, so none here). */
function mcpToolList(): McpToolDef[] {
  const deps: { [K in keyof Required<McpToolDeps>]: unknown } = {
    queries: ANY,
    mutations: ANY,
    commands: ANY,
    stores: { get: () => [] },
    sync: ANY,
    requests: ANY,
    online: () => true,
    now: () => 0,
    newId: () => '',
    errors: undefined,
    made: undefined,
  };
  return createMcpToolset(deps as McpToolDeps).tools();
}

/** A description's first sentence: what the tool does. */
const firstSentence = (text: string) =>
  (text.match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? text).trim();

const levelOf = (tool: McpToolDef) =>
  allows('read', tool.mode) ? 'Read' : 'Read & write';

function mcpTools() {
  const tools = mcpToolList();
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const placed = new Set<string>();
  const body: string[] = [];
  const rows = (names: readonly string[]) =>
    names.flatMap((name) => {
      const tool = byName.get(name);
      if (!tool) return [];
      placed.add(name);
      return [
        [
          code(tool.name),
          firstSentence(tool.description),
          tool.mode,
          levelOf(tool),
          (tool.calls ?? []).map(code).join(', '),
          [
            tool.jiraSearch ? 'needs Allow Jira searches' : '',
            tool.assistantLeftOut
              ? `not the Assistant's: ${LEFT_OUT_REASONS[tool.assistantLeftOut]}`
              : '',
          ]
            .filter(Boolean)
            .join('; '),
        ],
      ];
    });
  const head = ['tool', 'what it does', 'effect', 'level', 'calls', 'notes'];
  for (const set of TOOLSETS) {
    body.push('', `## ${set.title} (${code(set.id)})`, '', set.line, '');
    body.push(...table(head, rows(set.tools)));
  }
  const rest = tools.map((tool) => tool.name).filter((n) => !placed.has(n));
  if (rest.length > 0)
    body.push('', '## In no toolset', '', ...table(head, rows(rest)));
  return page(
    'MCP tools',
    `Every MCP tool of the app (docs/mcp-server.md), by toolset in Settings' order: what it does (its description's first sentence, as the model reads it), its effect, the least level that lists it, and what it runs. A plugin's commands are tools of their own while it's on (\`<plugin>_<command>\`).`,
    body,
  );
}

/** Each page, by its file in docs/reference/. */
export function referencePages(): Record<string, string> {
  return {
    'commands.md': commands(),
    'data.md': data(),
    'stores.md': stores(),
    'settings.md': settings(),
    'mcp-tools.md': mcpTools(),
  };
}
