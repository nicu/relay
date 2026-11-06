// A plugin's manifest (docs/plugins.md): what it is, what it may do, and
// where the app draws it. The app reads it without running the plugin, so
// Settings, ⌘K and the slots show a plugin before its process starts.

import { PALETTE_SECTIONS, type PaletteSection } from '../commands';
import {
  PLUGIN_SLOTS,
  type PluginSettingField,
  type PluginSettingValue,
  type PluginSlotId,
} from './slots';
import type { PluginViewSpec } from './views';

/**
 * What a plugin may change, as MCP's modes: `read` reads local data, `read-write`
 * also writes through the outbox. `off`: it doesn't run, and draws nothing.
 */
export type PluginAccess = 'off' | 'read' | 'read-write';

/** Handing the system a file: open it in its default app, or save it. */
export type PluginFileGrant = 'open' | 'save';

/** How long a contribution stays in a row that folds into ⋯: `low` folds first. */
export type PluginPriority = 'low' | 'normal' | 'high';

export interface PluginCommandSpec {
  /** Unique within the plugin; the app's id is `<plugin>.<name>`. */
  name: string;
  title: string;
  /** The ⌘K section it lists under, while a slot it fills is shown. */
  palette?: PaletteSection;
}

export interface PluginContribution {
  slot: PluginSlotId;
  /** A command of the same plugin, by its `name`. */
  command: string;
  title: string;
  /** A Lucide icon's name (`file-down`). */
  icon: string;
  priority: PluginPriority;
}

export interface PluginManifest {
  /** Lowercase words joined by `-`: `worklogs-csv`. */
  id: string;
  name: string;
  version: string;
  description: string;
  /** The most it needs; the user grants that or less. */
  access: Exclude<PluginAccess, 'off'>;
  files: PluginFileGrant[];
  commands: PluginCommandSpec[];
  contributions: PluginContribution[];
  /** Its settings (`settings.page`): fields Settings › Plugins draws under it. */
  settings: PluginSettingField[];
  /** Pages it fills (`plugin:<id>.<name>`): the sidebar, ⌘K and `nav.open` show them. */
  views: PluginViewSpec[];
}

const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const NAME = /^[a-z][a-zA-Z0-9]*$/;
const ICON = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PRIORITIES: PluginPriority[] = ['low', 'normal', 'high'];
const FILE_GRANTS: PluginFileGrant[] = ['open', 'save'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown, field: string) => {
  if (typeof value !== 'string' || !value.trim())
    throw new Error(`${field} must be text.`);
  return value.trim();
};

const listOf = (value: unknown, field: string): unknown[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${field} must be a list.`);
  return value;
};

function commandOf(raw: unknown, index: number): PluginCommandSpec {
  const where = `commands[${index}]`;
  if (!isRecord(raw)) throw new Error(`${where} must be an object.`);
  const name = text(raw.name, `${where}.name`);
  if (!NAME.test(name))
    throw new Error(`${where}.name must be a camelCase word: ${name}`);
  const palette = raw.palette;
  if (
    palette !== undefined &&
    !Object.hasOwn(PALETTE_SECTIONS, String(palette))
  )
    throw new Error(`${where}.palette is no ⌘K section: ${String(palette)}`);
  return {
    name,
    title: text(raw.title, `${where}.title`),
    ...(palette === undefined ? {} : { palette: palette as PaletteSection }),
  };
}

function contributionOf(
  raw: unknown,
  index: number,
  commands: PluginCommandSpec[],
): PluginContribution {
  const where = `contributions[${index}]`;
  if (!isRecord(raw)) throw new Error(`${where} must be an object.`);
  const slot = text(raw.slot, `${where}.slot`);
  if (!Object.hasOwn(PLUGIN_SLOTS, slot))
    throw new Error(`${where}.slot is no slot of the app: ${slot}`);
  const command = text(raw.command, `${where}.command`);
  if (!commands.some((spec) => spec.name === command))
    throw new Error(
      `${where}.command names no command of this plugin: ${command}`,
    );
  const icon = text(raw.icon, `${where}.icon`);
  if (!ICON.test(icon))
    throw new Error(`${where}.icon is no icon name: ${icon}`);
  const priority = raw.priority ?? 'normal';
  if (!PRIORITIES.includes(priority as PluginPriority))
    throw new Error(`${where}.priority must be low, normal or high.`);
  return {
    slot: slot as PluginSlotId,
    command,
    title: text(raw.title, `${where}.title`),
    icon,
    priority: priority as PluginPriority,
  };
}

function viewOf(
  raw: unknown,
  index: number,
  commands: PluginCommandSpec[],
): PluginViewSpec {
  const where = `views[${index}]`;
  if (!isRecord(raw)) throw new Error(`${where} must be an object.`);
  const name = text(raw.name, `${where}.name`);
  if (!NAME.test(name))
    throw new Error(`${where}.name must be a camelCase word: ${name}`);
  const command = text(raw.command, `${where}.command`);
  if (!commands.some((spec) => spec.name === command))
    throw new Error(
      `${where}.command names no command of this plugin: ${command}`,
    );
  const icon = text(raw.icon, `${where}.icon`);
  if (!ICON.test(icon))
    throw new Error(`${where}.icon is no icon name: ${icon}`);
  return { name, title: text(raw.title, `${where}.title`), icon, command };
}

const SETTING_TYPES = ['text', 'toggle', 'choice', 'secret'] as const;

function settingOf(raw: unknown, index: number): PluginSettingField {
  const where = `settings[${index}]`;
  if (!isRecord(raw)) throw new Error(`${where} must be an object.`);
  const key = text(raw.key, `${where}.key`);
  if (!NAME.test(key))
    throw new Error(`${where}.key must be a camelCase word: ${key}`);
  const label = text(raw.label, `${where}.label`);
  const type = raw.type;
  const fallback = raw.default;
  switch (type) {
    case 'text': {
      if (fallback !== undefined && typeof fallback !== 'string')
        throw new Error(`${where}.default must be text.`);
      const placeholder =
        raw.placeholder === undefined
          ? undefined
          : text(raw.placeholder, `${where}.placeholder`);
      return {
        key,
        label,
        type,
        ...(fallback === undefined ? {} : { default: fallback }),
        ...(placeholder === undefined ? {} : { placeholder }),
      };
    }
    case 'toggle':
      if (fallback !== undefined && typeof fallback !== 'boolean')
        throw new Error(`${where}.default must be true or false.`);
      return {
        key,
        label,
        type,
        ...(fallback === undefined ? {} : { default: fallback }),
      };
    case 'choice': {
      const options = listOf(raw.options, `${where}.options`).map(
        (option, at) => {
          if (!isRecord(option))
            throw new Error(`${where}.options[${at}] must be an object.`);
          return {
            value: text(option.value, `${where}.options[${at}].value`),
            label: text(option.label, `${where}.options[${at}].label`),
          };
        },
      );
      if (options.length === 0)
        throw new Error(`${where}.options must name at least one choice.`);
      if (
        fallback !== undefined &&
        !options.some((option) => option.value === fallback)
      )
        throw new Error(`${where}.default is none of its options.`);
      return {
        key,
        label,
        type,
        options,
        ...(fallback === undefined ? {} : { default: fallback as string }),
      };
    }
    case 'secret':
      if (fallback !== undefined)
        throw new Error(`${where}: a secret has no default.`);
      return { key, label, type };
    default:
      throw new Error(
        `${where}.type must be ${SETTING_TYPES.join(', ')}: ${String(type)}`,
      );
  }
}

/** A manifest as read from `plugin.json`, checked; throws saying what's wrong. */
export function parseManifest(raw: unknown): PluginManifest {
  if (!isRecord(raw)) throw new Error('A manifest must be an object.');
  const id = text(raw.id, 'id');
  if (!ID.test(id))
    throw new Error(`id must be lowercase words joined by -: ${id}`);
  const access = raw.access;
  if (access !== 'read' && access !== 'read-write')
    throw new Error('access must be read or read-write.');
  const files = listOf(raw.files, 'files').map((grant) => {
    if (!FILE_GRANTS.includes(grant as PluginFileGrant))
      throw new Error(`files may hold open and save, not ${String(grant)}.`);
    return grant as PluginFileGrant;
  });
  const commands = listOf(raw.commands, 'commands').map(commandOf);
  const names = new Set<string>();
  for (const { name } of commands) {
    if (names.has(name)) throw new Error(`Two commands are named ${name}.`);
    names.add(name);
  }
  return {
    id,
    name: text(raw.name, 'name'),
    version: text(raw.version, 'version'),
    description: text(raw.description, 'description'),
    access,
    files: [...new Set(files)],
    commands,
    contributions: listOf(raw.contributions, 'contributions').map(
      (contribution, index) => contributionOf(contribution, index, commands),
    ),
    settings: settingsOf(raw.settings),
    views: viewsOf(raw.views, commands),
  };
}

function viewsOf(raw: unknown, commands: PluginCommandSpec[]) {
  const views = listOf(raw, 'views').map((view, index) =>
    viewOf(view, index, commands),
  );
  const names = new Set<string>();
  for (const { name } of views) {
    if (names.has(name)) throw new Error(`Two views are named ${name}.`);
    names.add(name);
  }
  return views;
}

function settingsOf(raw: unknown): PluginSettingField[] {
  const settings = listOf(raw, 'settings').map(settingOf);
  const keys = new Set<string>();
  for (const { key } of settings) {
    if (keys.has(key)) throw new Error(`Two settings are named ${key}.`);
    keys.add(key);
  }
  return settings;
}

/** The app-wide id of a plugin's command: `worklogs-csv.export`. */
export const pluginCommandId = (plugin: string, name: string) =>
  `${plugin}.${name}`;

/** The plugin and command a `pluginCommandId` names, or null. */
export function splitPluginCommandId(
  id: string,
): { plugin: string; name: string } | null {
  const dot = id.lastIndexOf('.');
  if (dot <= 0) return null;
  return { plugin: id.slice(0, dot), name: id.slice(dot + 1) };
}

/** What the user granted, never more than the manifest asks for. */
export function grantedAccess(
  manifest: Pick<PluginManifest, 'access'>,
  chosen: PluginAccess | undefined,
): PluginAccess {
  if (!chosen || chosen === 'off') return 'off';
  return chosen === 'read-write' && manifest.access === 'read'
    ? 'read'
    : chosen;
}

/** A plugin as Settings and the slots see it: its manifest and what it got. */
export interface PluginInfo {
  manifest: PluginManifest;
  access: PluginAccess;
  /** Its last failure (it threw, or its process stopped), until it runs again. */
  error: string | null;
  /**
   * Why its process stopped when it crashed or hung, until the user restarts
   * it (`plugins.restart`): its buttons stay drawn, disabled.
   */
  stopped: string | null;
  /** Its settings' values (`pluginSettingValues`): never a secret's. */
  settings: Record<string, PluginSettingValue>;
  /** Its secret settings that hold a value in the keychain, by key. */
  secrets: string[];
  /** Its writes run without asking first (Ask before writing, answered for good). */
  writesAllowed: boolean;
}
