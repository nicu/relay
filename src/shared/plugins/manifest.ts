// A plugin's manifest (docs/plugins.md): what it is, what it may do, and
// where the app draws it. The app reads it without running the plugin, so
// Settings, ⌘K and the slots show a plugin before its process starts.

import type { AccessLevel } from '../access';
import { PALETTE_SECTIONS, type PaletteSection } from '../commands';
import { PLUGIN_SLOTS, type PluginSlotId } from './slots';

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
  access: Exclude<AccessLevel, 'off'>;
  files: PluginFileGrant[];
  commands: PluginCommandSpec[];
  contributions: PluginContribution[];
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
  };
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

/**
 * What the user granted, never more than the manifest asks for. A plugin
 * that ships with Relay (`builtIn`) has what its manifest asks, with no
 * row in Settings › Access: it's Relay's own feature.
 */
export function grantedAccess(
  manifest: Pick<PluginManifest, 'access'>,
  chosen: AccessLevel | undefined,
  builtIn = false,
): AccessLevel {
  if (builtIn) return manifest.access;
  if (!chosen || chosen === 'off') return 'off';
  return chosen === 'read-write' && manifest.access === 'read'
    ? 'read'
    : chosen;
}

/** A plugin as Settings and the slots see it: its manifest and what it got. */
export interface PluginInfo {
  manifest: PluginManifest;
  access: AccessLevel;
  /** It ships with Relay: on, with what its manifest asks, and no Access row. */
  builtIn: boolean;
  /** Its last failure (it threw, or its process stopped), until it runs again. */
  error: string | null;
  /**
   * Why its process stopped when it crashed or hung, until the user restarts
   * it (`plugins.restart`): its buttons stay drawn, disabled.
   */
  stopped: string | null;
}
