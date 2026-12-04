// ⌘K's rows: every one the palette could show right now, before a query
// ranks them (`paletteGroups`). A row says what it does as data; the hook
// that owns the palette carries it out.

import type { Playbook } from '../../shared/playbooks';
import {
  COMMANDS,
  PALETTE_SECTIONS,
  type CommandId,
  type CommandSpec,
} from '../../shared/commands';
import type { IssueSearchResult } from '../../shared/data/models';
import {
  appliesToSelection,
  isCompletingOperator,
  skillIssueKey,
  selectionCalls,
  selectionIssueKeys,
  selectionRowLabel,
  undoRowLabels,
  type PaletteCall,
  type PaletteQuery,
  type PaletteSelection,
  type RankedRow,
} from '../../shared/palette';
import { issueSkills, type Skill } from '../../shared/skills';
import type { UndoState } from '../../shared/undo';
import type { UpcomingRelease } from '../../shared/release-readiness';
import { skillIcon } from './conversationEntries';
import type { PluginPaletteEntry, PluginSettingsEntry } from './plugins';
import type { AccountView } from '../../shared/stores';
import { commandIcon } from './commandIcons';
import { AGENT_TARGETS } from '../../shared/agents';
import { ACCOUNT_SLOTS, variantOf, type BindingId } from '../../shared/keymap';
import { cleanIpcError } from '../lib/ipcError';
import { issueTypeView, type IssueTypeView } from './issueRow';
import { issueRowFields, operatorRows } from './paletteIssueRows';
import type { PaletteListRowView } from './paletteList';

/** What picking a row does. */
export type PaletteAction =
  | { kind: 'run'; calls: PaletteCall[] }
  /** Puts this query in the field; the palette stays. */
  | { kind: 'complete'; query: string }
  /** Looks what was typed up in Jira; the palette stays and reports back. */
  | { kind: 'lookup'; typed: string }
  | { kind: 'none' };

export interface CommandPaletteRow extends PaletteRowView, RankedRow {
  action: PaletteAction;
  /** Runs with the palette still open. */
  stay?: boolean;
}

/** A ⌘K lookup in Jira of what was typed, as a key, and how it went. */
export interface PaletteLookup {
  /** The query it was run for; a new query starts over. */
  query: string;
  state: 'running' | 'missing' | 'failed';
  key: string;
  error?: string;
}

/** What ⌘K's rows depend on. */
export interface CommandPaletteInput {
  query: string;
  read: PaletteQuery;
  selection: PaletteSelection | null;
  undo: UndoState;
  skills: readonly Skill[];
  /** The account's playbooks (docs/plans/playbooks.md › Playbooks). */
  playbooks: readonly Playbook[];
  /** Plugin commands a shown slot offers (`pluginPaletteEntries`). */
  plugins?: readonly PluginPaletteEntry[];
  /** Plugins' settings dialogs (`pluginSettingsEntries`). */
  pluginSettings?: readonly PluginSettingsEntry[];
  /** Every account the app knows (the `accounts` store). */
  accounts?: readonly AccountView[];
  /** The projects' upcoming releases (query `releases`): Go to each one's page. */
  releases?: readonly UpcomingRelease[];
  hasRepositories: boolean;
  /** The stored issues matching the query; `done` once they're in. */
  issues: readonly IssueSearchResult[];
  done: boolean;
  lookup: PaletteLookup | null;
  offline: boolean;
  keysFor: (id: BindingId) => string[];
  /** Whether it would do anything now; `params`: one row's (its kind). */
  canRun: (id: CommandId, params?: unknown) => boolean;
  hasSuggestion: (key: string) => boolean;
}

const run = (id: CommandId, params?: unknown): PaletteAction => ({
  kind: 'run',
  calls: [{ id, params }],
});

/** The catalog's rows: the selection's commands, then the global ones. */
function catalogRows({
  selection,
  undo,
  keysFor,
  canRun,
  hasSuggestion,
}: CommandPaletteInput) {
  const rows: CommandPaletteRow[] = [];
  const undoLabels = undoRowLabels(undo);
  const catalog = Object.entries(COMMANDS) as [CommandId, CommandSpec][];
  for (const [id, spec] of catalog) {
    const palette = spec.palette;
    if (!palette || !canRun(id)) continue;
    const label = palette.title ?? spec.title;
    const keys = keysFor(palette.keysOf ?? id);

    // A row per kind, each under its own section or selection, offered
    // only where its kind is handled.
    if (palette.entries?.some((entry) => entry.section || entry.appliesTo)) {
      palette.entries.forEach((entry, index) => {
        if (!canRun(id, entry.params)) return;
        const appliesTo = entry.appliesTo ?? palette.appliesTo;
        const keywords = entry.keywords ?? palette.keywords;
        if (appliesTo) {
          const own = {
            ...palette,
            appliesTo,
            single: entry.single ?? palette.single,
          };
          if (
            !selection ||
            !appliesToSelection(id, own, selection, hasSuggestion)
          )
            return;
          rows.push({
            id: `palette:${id}#${index}`,
            section: 'selection',
            context: keywords ?? '',
            icon: commandIcon(id),
            label: entry.title,
            keys,
            global: false,
            action: run(id, entry.params),
          });
          return;
        }
        const section = entry.section ?? palette.section;
        if (!section) return;
        rows.push({
          id: `palette:${id}#${index}`,
          section,
          context: keywords
            ? `${PALETTE_SECTIONS[section]} ${keywords}`
            : PALETTE_SECTIONS[section],
          icon: commandIcon(id),
          label: entry.title,
          keys,
          global: true,
          action: run(id, entry.params),
        });
      });
      continue;
    }

    if (palette.appliesTo) {
      if (
        !selection ||
        !appliesToSelection(id, palette, selection, hasSuggestion)
      )
        continue;
      const issueKeys = selectionIssueKeys(id, selection);
      // One row per entry, its params over each call's (the selection's key
      // in its place): Move to the next column, to the previous.
      const choices = palette.entries ?? [{ title: label, params: undefined }];
      const several = choices.length > 1;
      choices.forEach((entry, index) => {
        const calls =
          palette.appliesTo === 'issue'
            ? selectionCalls(id, palette, selection).map((call) => ({
                ...call,
                params: {
                  ...(entry.params as object),
                  ...(call.params as object),
                },
              }))
            : null;
        rows.push({
          id: several ? `palette:${id}#${index}` : `palette:${id}`,
          section: 'selection',
          context: palette.keywords ?? '',
          icon: commandIcon(id),
          label: selectionRowLabel(entry.title, spec.title, issueKeys),
          keys: several ? keysFor(variantOf(id, index) ?? id) : keys,
          global: false,
          action: calls ? { kind: 'run', calls } : run(id, entry.params),
        });
      });
      continue;
    }

    const section = palette.section;
    if (!section) continue;
    const undoLabel = undoLabels[id];
    if (undoLabel === null) continue;
    const entries = (
      palette.entries ?? [{ title: label, params: undefined }]
    ).map((entry) => (undoLabel ? { ...entry, title: undoLabel } : entry));
    const several = entries.length > 1;
    entries.forEach((entry, index) => {
      rows.push({
        id: several ? `palette:${id}#${index}` : `palette:${id}`,
        section,
        context: palette.keywords
          ? `${PALETTE_SECTIONS[section]} ${palette.keywords}`
          : PALETTE_SECTIONS[section],
        icon: commandIcon(id),
        label: entry.title,
        keys: several ? [] : keys,
        global: true,
        action: run(id, entry.params),
      });
    });
  }
  return rows;
}

/**
 * One issue selected: Open it in each outside AI app
 * (`issues.openInAgent { target }`, docs/open-in-apps.md).
 */
function agentRows({
  selection,
  canRun,
}: CommandPaletteInput): CommandPaletteRow[] {
  const key = skillIssueKey(selection);
  if (!key || !canRun('issues.openInAgent')) return [];
  return AGENT_TARGETS.map((info) => ({
    id: `palette:issues.openInAgent#${info.target}`,
    section: 'selection',
    context: `${info.label} ai agent`,
    icon: commandIcon('issues.openInAgent'),
    label: `Open ${key} in ${info.label}`,
    keys: [],
    global: false,
    action: run('issues.openInAgent', { key, target: info.target }),
  }));
}

/** One issue selected: each of its skills runs on it (`issues.runSkill`). */
function skillRows({
  selection,
  skills,
  hasRepositories,
  canRun,
}: CommandPaletteInput): CommandPaletteRow[] {
  const key = skillIssueKey(selection);
  if (!key || !canRun('issues.runSkill')) return [];
  return issueSkills([...skills])
    .filter((skill) => hasRepositories || !skill.needsCode)
    .map((skill) => ({
      id: `palette:skill:${skill.id}`,
      section: 'selection',
      context: 'assistant ai skill draft',
      icon: skillIcon(skill.icon),
      label: `${skill.name} for ${key}`,
      keys: [],
      global: false,
      action: run('issues.runSkill', { key, skillId: skill.id }),
    }));
}

/** One issue selected: each playbook runs on it (its run dialog). */
function playbookRows({
  selection,
  playbooks,
  canRun,
}: CommandPaletteInput): CommandPaletteRow[] {
  const key = skillIssueKey(selection);
  if (!key || !canRun('playbooks.open')) return [];
  return playbooks.map((playbook) => ({
    id: `palette:playbook:${playbook.id}`,
    section: 'selection',
    context: 'playbook run steps workflow',
    icon: commandIcon('playbooks.pick'),
    label: `Run “${playbook.name}” on ${key}`,
    keys: [],
    global: false,
    action: run('playbooks.open', { id: playbook.id, key }),
  }));
}

/** Plugins' commands, while a slot they fill is shown: run with its context. */
function pluginRows({
  plugins = [],
  canRun,
}: CommandPaletteInput): CommandPaletteRow[] {
  if (!canRun('plugins.run')) return [];
  return plugins.map((entry) => ({
    id: `palette:plugin:${entry.command}`,
    section: entry.section,
    context: `${PALETTE_SECTIONS[entry.section]} plugin`,
    icon: entry.icon,
    label: entry.title,
    keys: [],
    global: true,
    action: run('plugins.run', {
      command: entry.command,
      context: entry.context,
      origin: 'palette',
    }),
  }));
}

/** Each plugin's settings dialog, while it's on. */
function pluginSettingsRows({
  pluginSettings = [],
  canRun,
}: CommandPaletteInput): CommandPaletteRow[] {
  if (!canRun('plugins.settings')) return [];
  return pluginSettings.map((entry) => ({
    id: `palette:plugin-settings:${entry.plugin}`,
    section: 'app',
    context: `${PALETTE_SECTIONS.app} plugin`,
    icon: commandIcon('plugins.settings'),
    label: entry.title,
    keys: [],
    global: true,
    action: run('plugins.settings', { plugin: entry.plugin }),
  }));
}

/** Go to each upcoming release's page, across the projects it's in. */
export function releaseRows({
  releases = [],
  canRun,
}: CommandPaletteInput): CommandPaletteRow[] {
  if (!canRun('releases.open')) return [];
  return releases.map((release) => ({
    id: `palette:release:${release.key}`,
    section: 'go',
    context: `${PALETTE_SECTIONS.go} release fix version ${release.projects.join(' ')}`,
    icon: commandIcon('releases.open'),
    label: `Go to release ${release.name}`,
    keys: [],
    global: true,
    action: run('releases.open', { name: release.name }),
  }));
}

/**
 * Switch to each account the window doesn't show (docs/plans/multi-account.md):
 * a signed-in one with its ⇧⌥⌘ digit, a signed-out one to sign in again.
 */
export function accountRows({
  accounts = [],
  keysFor,
  canRun,
}: CommandPaletteInput): CommandPaletteRow[] {
  if (!canRun('accounts.switchTo') || accounts.length < 2) return [];
  const signedIn = accounts.filter((account) => account.signedIn);
  return accounts
    .filter((account) => !account.shown)
    .map((account) => {
      const nth = signedIn.indexOf(account);
      return {
        id: `palette:account:${account.key}`,
        section: 'app',
        context: `${PALETTE_SECTIONS.app} account workspace site ${account.host} ${account.email ?? ''}`,
        icon: commandIcon('accounts.switchTo'),
        label: account.signedIn
          ? `Switch to ${account.name}`
          : `Sign in to ${account.name}`,
        keys:
          nth >= 0 && nth < ACCOUNT_SLOTS.length
            ? keysFor(ACCOUNT_SLOTS[nth])
            : [],
        global: true,
        action: run('accounts.switchTo', { account: account.key }),
      };
    });
}

/** Offers to look what was typed up in Jira, as a key, and says how it went. */
export function lookupRow(
  typed: string,
  lookup: PaletteLookup | null,
  offline: boolean,
): CommandPaletteRow {
  const current = lookup?.query === typed ? lookup : null;
  const base = {
    id: 'palette:lookup',
    section: 'issues',
    context: '',
    icon: 'search' as const,
    keys: [],
    global: false,
    stay: true,
  };
  const retry: PaletteAction = { kind: 'lookup', typed };
  if (current?.state === 'running') {
    return {
      ...base,
      label: `Looking up ${current.key}…`,
      action: { kind: 'none' },
    };
  }
  if (current?.state === 'missing') {
    return {
      ...base,
      label: `${current.key} isn’t in Jira, or you can’t see it`,
      action: retry,
    };
  }
  if (current?.state === 'failed') {
    return {
      ...base,
      label: `Couldn’t look up ${current.key}`,
      meta: current.error && cleanIpcError(current.error),
      action: retry,
    };
  }
  return {
    ...base,
    label: `Look up “${typed}” in Jira`,
    meta: offline ? 'Jira is offline' : undefined,
    action: offline ? { kind: 'none' } : retry,
  };
}

/** Search for “…”: the Search page on what was typed (`search.open`). */
export function searchPageRow(
  typed: string,
  keysFor: CommandPaletteInput['keysFor'],
): CommandPaletteRow {
  return {
    id: 'palette:search',
    section: 'search',
    context: '',
    icon: 'search',
    label: `Search for “${typed}”`,
    meta: 'Issues, comments, code and docs',
    keys: keysFor('search.open'),
    global: false,
    action: run('search.open', { query: typed }),
  };
}

/**
 * What a typed query adds: stored issues, the lookup, the Search page,
 * search operators.
 */
function searchRows({
  query,
  read,
  issues,
  done,
  lookup,
  offline,
  keysFor,
}: CommandPaletteInput): CommandPaletteRow[] {
  const rows: CommandPaletteRow[] = issues.map((issue) => ({
    ...issueRowFields(issue),
    id: `palette:issue:${issue.key}`,
    section: 'issues',
    context: issue.key,
    meta: issue.status.name,
    keys: [],
    global: false,
    action: run('issues.open', { key: issue.key }),
  }));
  // Nothing stored matches: offer to look it up in Jira, as a key (⌘P also
  // searches Jira's text).
  if (done && issues.length === 0 && !read.operators) {
    rows.push(lookupRow(query.trim(), lookup, offline));
  }
  // Everything the query finds, every kind, on a page of its own.
  rows.push(searchPageRow(query.trim(), keysFor));
  const first = isCompletingOperator(query);
  for (const row of operatorRows(query)) {
    const { id, complete, ...drawn } = row;
    rows.push({
      ...drawn,
      id: `palette:${id}`,
      section: 'operators',
      context: '',
      keys: [],
      global: false,
      first,
      stay: true,
      action: { kind: 'complete', query: complete },
    });
  }
  return rows;
}

/** Every row ⌘K could show now, before a query ranks them. */
export function commandPaletteRows(
  input: CommandPaletteInput,
): CommandPaletteRow[] {
  const { query, read } = input;
  return [
    // Operators make the query an issue search only.
    ...(read.operators
      ? []
      : [
          ...catalogRows(input),
          ...agentRows(input),
          ...skillRows(input),
          ...playbookRows(input),
          ...pluginRows(input),
          ...pluginSettingsRows(input),
          ...accountRows(input),
          ...releaseRows(input),
        ]),
    ...(query.trim() && !read.commandsOnly ? searchRows(input) : []),
  ];
}

/** What the selection commands act on, as the chip over the field shows it. */
export function selectionChip(
  selection: CommandPaletteInput['selection'],
): { issueKey?: string; type?: IssueTypeView; text: string } | undefined {
  if (!selection) return undefined;
  if (selection.count > 1) return { text: `${selection.count} selected` };
  return {
    issueKey: selection.key,
    type: selection.type ? issueTypeView(selection.type) : undefined,
    text: selection.title ?? '',
  };
}

export interface PaletteRowView extends Omit<
  PaletteListRowView,
  'epic' | 'mark' | 'keys'
> {
  keys: string[];
}
