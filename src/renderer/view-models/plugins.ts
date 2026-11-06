// What plugins add to a slot, shaped for the slot's presenter and for ⌘K
// (docs/plugins.md › Slots). Plain functions of `plugins.list`.

import type { PaletteSection } from '../../shared/commands';
import {
  pluginCommandId,
  type PluginAccess,
  type PluginFileGrant,
  type PluginInfo,
} from '../../shared/plugins/manifest';
import {
  HEADER_PRIORITY,
  type PluginSection,
  type PluginSettingField,
  type PluginSettingValue,
  type PluginSlotContexts,
  type PluginSlotId,
  type PluginTone,
} from '../../shared/plugins/slots';
import type { IconName } from '../primitives';
import { pluginViewPage } from '../../shared/plugins/views';

/** A contribution as a slot draws it. */
export interface PluginActionView {
  /** The plugin command it runs: `worklogs-csv.export`. */
  command: string;
  title: string;
  icon: IconName;
  /** `HeaderItem`'s: lower folds into ⋯ first. */
  priority: number;
  /** Its process crashed or hung: drawn, but not clickable until restarted. */
  disabled: boolean;
}

/** The contributions to this slot of every plugin that's on, in plugin order. */
export function pluginActions(
  plugins: readonly PluginInfo[],
  slot: PluginSlotId,
): PluginActionView[] {
  return plugins
    .filter((plugin) => plugin.access !== 'off')
    .flatMap(({ manifest, stopped }) =>
      manifest.contributions
        .filter((contribution) => contribution.slot === slot)
        .map((contribution) => ({
          command: pluginCommandId(manifest.id, contribution.command),
          title: contribution.title,
          icon: `lucide:${contribution.icon}` as const,
          priority: HEADER_PRIORITY[contribution.priority],
          disabled: stopped !== null,
        })),
    );
}

/** A slot shown now, with the context its contributions run with. */
export type ShownSlots = Partial<{
  [S in PluginSlotId]: PluginSlotContexts[S];
}>;

/** One ⌘K row of a plugin command, run in a slot that's shown. */
export interface PluginPaletteEntry {
  command: string;
  title: string;
  icon: IconName;
  /** Its plugin: the ⌘K section it lists under, named after the plugin. */
  plugin: { id: string; name: string };
  /** The section its manifest names, matched as a word of the row. */
  section: PaletteSection;
  /** What picking it runs: the command with the slot's context, or Copy as. */
  call:
    | { id: 'plugins.run'; params: { command: string; context: unknown } }
    | { id: 'plugins.copyAs'; params: { command: string; keys: string[] } }
    /** A view of the plugin's: its page. */
    | { id: 'nav.open'; params: { page: string } };
}

/**
 * The slots ⌘K's selection fills (its issues): one issue's menu, or the
 * selection's, and Copy as.
 */
export function selectionSlots(issueKeys: readonly string[]): ShownSlots {
  if (issueKeys.length === 0) return {};
  const keys = [...issueKeys];
  return {
    [keys.length === 1 ? 'issue.menu' : 'selection.menu']: { keys },
    'copy.transform': { keys },
  };
}

/**
 * ⌘K's plugin rows: a command with a palette section, once for the first
 * shown slot one of its contributions fills, with that slot's context; each
 * plugin's rows under a section of its own.
 */
export function pluginPaletteEntries(
  plugins: readonly PluginInfo[],
  shown: ShownSlots,
): PluginPaletteEntry[] {
  return [...commandEntries(plugins, shown), ...viewEntries(plugins)];
}

/** ⌘K's Go to rows for each view of a plugin that's on, under its section. */
function viewEntries(plugins: readonly PluginInfo[]): PluginPaletteEntry[] {
  return pluginViewItems(plugins).map((item) => ({
    // Its page: never a command's id.
    command: item.id,
    title: item.label,
    icon: item.icon,
    plugin: item.plugin,
    section: 'go' as const,
    call: { id: 'nav.open' as const, params: { page: item.id } },
  }));
}

/** A plugin's view as the sidebar lists it: its page, title and icon. */
export interface PluginViewItem {
  /** The page: `plugin:issue-tools.stale`. */
  id: string;
  /** The view: `issue-tools.stale`. */
  view: string;
  label: string;
  icon: IconName;
  plugin: { id: string; name: string };
}

/** The views of every plugin that's on, in plugin order: the sidebar's pages after the app's. */
export function pluginViewItems(
  plugins: readonly PluginInfo[],
): PluginViewItem[] {
  return plugins
    .filter((plugin) => plugin.access !== 'off')
    .flatMap(({ manifest }) =>
      manifest.views.map((spec) => {
        const view = pluginCommandId(manifest.id, spec.name);
        return {
          id: pluginViewPage(view),
          view,
          label: spec.title,
          icon: `lucide:${spec.icon}` as const,
          plugin: { id: manifest.id, name: manifest.name },
        };
      }),
    );
}

function commandEntries(
  plugins: readonly PluginInfo[],
  shown: ShownSlots,
): PluginPaletteEntry[] {
  return plugins
    .filter((plugin) => plugin.access !== 'off' && plugin.stopped === null)
    .flatMap(({ manifest }) =>
      manifest.commands.flatMap((command) => {
        if (!command.palette) return [];
        const contribution = manifest.contributions.find(
          (c) => c.command === command.name && shown[c.slot] !== undefined,
        );
        if (!contribution) return [];
        const id = pluginCommandId(manifest.id, command.name);
        const context = shown[contribution.slot];
        return [
          {
            command: id,
            title: command.title,
            icon: `lucide:${contribution.icon}` as const,
            plugin: { id: manifest.id, name: manifest.name },
            section: command.palette,
            call:
              contribution.slot === 'copy.transform'
                ? {
                    id: 'plugins.copyAs' as const,
                    params: {
                      command: id,
                      keys: (context as { keys: string[] }).keys,
                    },
                  }
                : {
                    id: 'plugins.run' as const,
                    params: { command: id, context },
                  },
          },
        ];
      }),
    );
}

/** A badge's or row's tone as the app's pills draw it. */
export const PLUGIN_TONES: Record<
  PluginTone,
  'muted' | 'ok' | 'rev' | 'bad' | 'sel'
> = {
  neutral: 'muted',
  good: 'ok',
  warn: 'rev',
  bad: 'bad',
  info: 'sel',
};

/** A row of a plugin's section as `PluginSectionRowPresenter` draws it. */
export interface PluginSectionRowView {
  id: string;
  title: string;
  detail?: string;
  issueKey?: string;
  tone?: (typeof PLUGIN_TONES)[PluginTone];
}

/** A plugin's section, drawn: its rows with ids and tones, and its hint. */
export function pluginSectionView(
  section: PluginSection | undefined,
  status: 'loading' | 'ready' | 'error',
  error: string | undefined,
) {
  const rows: PluginSectionRowView[] = (section?.rows ?? []).map(
    (row, index) => ({
      id: `${index}:${row.issueKey ?? row.title}`,
      title: row.title,
      ...(row.detail ? { detail: row.detail } : {}),
      ...(row.issueKey ? { issueKey: row.issueKey } : {}),
      ...(row.tone ? { tone: PLUGIN_TONES[row.tone] } : {}),
    }),
  );
  const fields = section?.fields ?? [];
  let hint: string | undefined;
  if (status === 'error')
    hint = `Couldn’t read it: ${error ?? 'the plugin failed'}`;
  else if (status === 'loading') hint = 'Reading…';
  else if (fields.length === 0 && rows.length === 0)
    hint = section?.empty ?? 'Nothing to show.';
  return { fields, rows, hint };
}

/** A row badge as `IssueRowPresenter` draws it. */
export interface PluginBadgeView {
  command: string;
  text: string;
  tone: (typeof PLUGIN_TONES)[PluginTone];
}

/** One of a plugin's settings as Settings › Plugins draws it. */
export type PluginSettingView =
  | {
      key: string;
      label: string;
      type: 'text';
      value: string;
      placeholder?: string;
    }
  | { key: string; label: string; type: 'toggle'; value: boolean }
  | {
      key: string;
      label: string;
      type: 'choice';
      value: string;
      options: { value: string; label: string }[];
    }
  | { key: string; label: string; type: 'secret'; stored: boolean };

/**
 * A plugin's settings (`settings.page`) with their values, while it's on:
 * an off plugin's settings aren't shown, as nothing else of it is.
 */
export function pluginSettingViews({
  manifest,
  access,
  settings,
  secrets,
}: PluginInfo): PluginSettingView[] {
  if (access === 'off') return [];
  return manifest.settings.map((field: PluginSettingField) => {
    const value: PluginSettingValue | undefined = settings[field.key];
    switch (field.type) {
      case 'secret':
        return {
          key: field.key,
          label: field.label,
          type: 'secret',
          stored: secrets.includes(field.key),
        };
      case 'toggle':
        return {
          key: field.key,
          label: field.label,
          type: 'toggle',
          value: value === true,
        };
      case 'choice':
        return {
          key: field.key,
          label: field.label,
          type: 'choice',
          value: String(value ?? ''),
          options: field.options,
        };
      case 'text':
        return {
          key: field.key,
          label: field.label,
          type: 'text',
          value: String(value ?? ''),
          ...(field.placeholder ? { placeholder: field.placeholder } : {}),
        };
    }
  });
}

const ACCESS_LABELS: Record<PluginAccess, string> = {
  off: 'Off',
  read: 'Read',
  'read-write': 'Read & write',
};

const FILE_WORDS: Record<PluginFileGrant, string> = {
  open: 'open',
  save: 'save',
};

/** Settings › Plugins' row: the access it may get, and what it says of itself. */
export function pluginRowView({
  manifest,
  access,
  error,
  stopped,
  writesAllowed,
}: PluginInfo) {
  const levels: PluginAccess[] =
    manifest.access === 'read-write'
      ? ['off', 'read', 'read-write']
      : ['off', 'read'];
  const asks = [
    manifest.access === 'read-write' ? 'read and change issues' : 'read',
    manifest.files.length > 0 &&
      `${manifest.files.map((grant) => FILE_WORDS[grant]).join(' and ')} files`,
  ].filter(Boolean);
  return {
    id: manifest.id,
    name: manifest.name,
    description: [
      manifest.description,
      `Asks to ${asks.join(', and to ')}. Version ${manifest.version}.`,
      stopped
        ? `Stopped: ${stopped}. Restart it to run it again.`
        : error && `Last run failed: ${error}`,
    ]
      .filter(Boolean)
      .join(' '),
    options: levels.map((value) => ({ value, label: ACCESS_LABELS[value] })),
    access,
    stopped: stopped !== null,
    /** Ask before writing, shown while it may write: on unless answered for good. */
    askBeforeWrite: access === 'read-write' ? !writesAllowed : undefined,
  };
}
