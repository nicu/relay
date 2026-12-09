// The Guide's reference pages, made from the app's own registries before
// every build (docs/plans/docs-site.md › Reference pages are generated):
// shortcuts as Settings › Keyboard groups them, search operators as
// Settings › Search lists them, every setting as the Settings window shows
// it. Written to guide/reference/ and committed, so a change in the app
// shows as a change in its docs (npm run docs:refresh); never edited by hand.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindingLabel, KEYMAP } from '../../src/shared/keymap';
import {
  SEARCH_GROUPS,
  SEARCH_OPERATORS,
  type SearchOperatorGroup,
} from '../../src/shared/issue-search';
import { SETTINGS, SETTINGS_NAV } from '../../src/shared/settings';
import {
  SHORTCUT_GROUPS,
  shortcutLabel,
} from '../../src/shared/shortcut-editor';

const out = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../guide/reference',
);

/** Text for a Markdown table cell. */
const cell = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n+/g, ' ');

/** Inline code that may itself hold backticks. */
const code = (text: string) => {
  const fence = text.includes('`') ? '``' : '`';
  return `${fence}${text.includes('`') ? ` ${text} ` : text}${fence}`;
};

const MADE =
  'This page is made from Relay itself, so it always matches the version it documents.';

function page(
  file: string,
  front: { title: string; description: string; position: number },
  body: string[],
) {
  const text = [
    '---',
    `title: ${JSON.stringify(front.title)}`,
    `description: ${JSON.stringify(front.description)}`,
    `sidebar_position: ${front.position}`,
    '---',
    '',
    ...body,
    '',
  ].join('\n');
  writeFileSync(path.join(out, file), text);
}

function shortcuts() {
  const body = [
    `${MADE} You can change any of these in Settings › Keyboard; this page lists the defaults.`,
    '',
    '⌘ is Ctrl on Windows and Linux, ⌥ is Alt and ⇧ is Shift. Shortcuts without ⌘ act in the view that has focus (a list, the board, the open issue), never while you type in a field.',
  ];
  for (const group of SHORTCUT_GROUPS) {
    const rows = group.ids.flatMap((id) => {
      const binding = KEYMAP[id];
      return binding ? [{ id, binding }] : [];
    });
    if (rows.length === 0) continue;
    body.push('', `## ${group.title}`, '');
    if (group.note) body.push(group.note, '');
    body.push('| Command | macOS | Windows and Linux |', '| --- | --- | --- |');
    for (const { id, binding } of rows) {
      body.push(
        `| ${cell(shortcutLabel(id))} | ${code(bindingLabel(binding, 'macos'))} | ${code(bindingLabel(binding, 'windows'))} |`,
      );
    }
  }
  page(
    'keyboard-shortcuts.md',
    {
      title: 'Keyboard shortcuts',
      description:
        'Every shortcut Relay has by default, grouped as Settings › Keyboard shows them.',
      position: 1,
    },
    body,
  );
}

function searchOperators() {
  const body = [
    `${MADE} Type these in ⌘K or ⌘P (Go to issue). Several together must all match.`,
  ];
  for (const [id, group] of Object.entries(SEARCH_GROUPS)) {
    const operators = SEARCH_OPERATORS.filter(
      (spec) => spec.group === (id as SearchOperatorGroup),
    );
    if (operators.length === 0) continue;
    body.push('', `## ${group.title}`, '');
    if (group.note) body.push(group.note, '');
    for (const spec of operators) {
      const names = [spec.name, ...(spec.aliases ?? [])]
        .map((name) => code(`${name}:`))
        .join(', ');
      body.push(`### ${code(spec.syntax)}`, '', spec.detail, '');
      if (spec.aliases?.length) body.push(`Also written ${names}.`, '');
      if (spec.values?.length)
        body.push(`Values: ${spec.values.map(code).join(', ')}.`, '');
      if (spec.examples.length)
        body.push(`Try: ${spec.examples.map(code).join(', ')}.`, '');
    }
  }
  page(
    'search-operators.md',
    {
      title: 'Search operators',
      description:
        'What you can type in ⌘K and Go to issue to find issues: words, people, fields, state and dates.',
      position: 2,
    },
    body,
  );
}

function settings() {
  const body = [
    `${MADE} Open Settings with ⌘, (Ctrl+, on Windows and Linux), or find any of these in ⌘K by its name.`,
  ];
  for (const nav of SETTINGS_NAV) {
    // Pages such as Rules or Errors sit in the sidebar too: only sections
    // have settings.
    const sections = nav.items.flatMap(
      (id) => SETTINGS.find((section) => section.id === id) ?? [],
    );
    if (sections.length === 0) continue;
    body.push('', `## ${nav.name}`);
    for (const section of sections) {
      body.push('', `### ${section.title}`, '', section.description);
      for (const group of section.groups) {
        const rows = group.rows;
        if (rows.length === 0) continue;
        if (group.title) body.push('', `**${group.title}**`);
        body.push('');
        for (const row of rows) {
          body.push(
            row.description
              ? `- **${row.label}**: ${row.description}`
              : `- **${row.label}**`,
          );
        }
      }
    }
  }
  page(
    'settings.md',
    {
      title: 'Settings',
      description:
        'Every setting in Relay, section by section, as the Settings page shows them.',
      position: 3,
    },
    body,
  );
}

mkdirSync(out, { recursive: true });
writeFileSync(
  path.join(out, '_category_.json'),
  `${JSON.stringify({ label: 'Reference', position: 90 }, null, 2)}\n`,
);
shortcuts();
searchOperators();
settings();
// Formatted as the repository's own files are, so a build leaves them as
// committed and they pass `npm run lint`.
const repo = path.resolve(out, '../../..');
spawnSync(
  process.execPath,
  [
    path.join(repo, 'node_modules/oxfmt/bin/oxfmt'),
    '--write',
    `${path.relative(repo, out)}/`,
  ],
  { cwd: repo, stdio: 'ignore' },
);
console.log(`reference: wrote ${path.relative(process.cwd(), out)}`);
