// A plugin's manifest (docs/plugins.md): what it is, what it may do, and
// where the app draws it. The app reads it without running the plugin, so
// Settings, ⌘K and the slots show a plugin before its process starts.

import { EFFECT_LEVEL, type AccessLevel, type Effect } from '../access';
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
  /**
   * What it does (shared/access.ts › Effect): who may run it as a tool,
   * and whether it asks first. Default `read`; one that needs Read & write
   * needs a plugin that asks for it.
   */
  effect: Effect;
  /**
   * Its input as a JSON Schema object (`{ type: 'object', properties }`):
   * an MCP client's and the Assistant's tool takes it. None: no input.
   */
  input?: PluginInputSchema;
}

/** A command's input: an object of plain values (text, numbers, true/false, lists of text). */
export interface PluginInputSchema {
  type: 'object';
  properties: Record<string, PluginInputProperty>;
  required?: string[];
}

export interface PluginInputProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array';
  description?: string;
  enum?: string[];
  /** A list's items: text. */
  items?: { type: 'string' };
}

export interface PluginContribution {
  slot: PluginSlotId;
  /** A command of the same plugin, by its `name`. */
  command: string;
  title: string;
  /** A Lucide icon's name (`file-down`). */
  icon: string;
  priority: PluginPriority;
  /**
   * `when.statuses`: shown only on an issue in one of these statuses (by
   * name, any case); none, on every one. Read without running the plugin.
   */
  statuses?: string[];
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
  /**
   * What its data means and how to use its commands well, for an agent:
   * the plugin is one toolset (docs/assistant.md › Toolsets). Its
   * description stands in without it.
   */
  about?: string;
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

const EFFECTS = Object.keys(EFFECT_LEVEL) as Effect[];
const PROPERTY_TYPES = ['string', 'number', 'integer', 'boolean', 'array'];

/** A command's input schema, checked: an object of plain values. */
function inputOf(raw: unknown, where: string): PluginInputSchema | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw) || raw.type !== 'object' || !isRecord(raw.properties))
    throw new Error(`${where} must be { type: 'object', properties }.`);
  const properties: Record<string, PluginInputProperty> = {};
  for (const [name, value] of Object.entries(raw.properties)) {
    if (!isRecord(value) || !PROPERTY_TYPES.includes(String(value.type)))
      throw new Error(
        `${where}.properties.${name}.type must be one of ${PROPERTY_TYPES.join(', ')}.`,
      );
    properties[name] = {
      type: value.type as PluginInputProperty['type'],
      ...(typeof value.description === 'string'
        ? { description: value.description }
        : {}),
      ...(Array.isArray(value.enum) ? { enum: value.enum.map(String) } : {}),
      ...(value.type === 'array' ? { items: { type: 'string' as const } } : {}),
    };
  }
  const required = listOf(raw.required, `${where}.required`).map(String);
  const unknown = required.filter((name) => !(name in properties));
  if (unknown.length)
    throw new Error(
      `${where}.required names no property: ${unknown.join(', ')}`,
    );
  return {
    type: 'object',
    properties,
    ...(required.length ? { required } : {}),
  };
}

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
  const effect = raw.effect ?? 'read';
  if (!EFFECTS.includes(effect as Effect))
    throw new Error(`${where}.effect is no effect: ${String(effect)}`);
  const input = inputOf(raw.input, `${where}.input`);
  return {
    name,
    title: text(raw.title, `${where}.title`),
    ...(palette === undefined ? {} : { palette: palette as PaletteSection }),
    effect: effect as Effect,
    ...(input ? { input } : {}),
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
  if (raw.when !== undefined && !isRecord(raw.when))
    throw new Error(`${where}.when must be an object.`);
  const statuses =
    raw.when?.statuses === undefined
      ? undefined
      : listOf(raw.when.statuses, `${where}.when.statuses`).map((name, at) =>
          text(name, `${where}.when.statuses[${at}]`),
        );
  return {
    slot: slot as PluginSlotId,
    command,
    title: text(raw.title, `${where}.title`),
    icon,
    priority: priority as PluginPriority,
    ...(statuses ? { statuses } : {}),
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
  // A command never does more than the plugin asks to.
  for (const command of commands) {
    if (EFFECT_LEVEL[command.effect] === 'read-write' && access === 'read')
      throw new Error(
        `${command.name}'s effect ${command.effect} needs access read-write.`,
      );
  }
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
    ...(typeof raw.about === 'string' && raw.about.trim()
      ? { about: raw.about.trim() }
      : {}),
  };
}

/** A plugin command's tool name, for MCP and the Assistant: `worklogs_csv_export`. */
export const pluginToolName = (plugin: string, name: string) =>
  `${plugin.replace(/-/g, '_')}_${name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;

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
  /** Its commands running now, and the issue each runs on (its context's or params' `key`). */
  running: { command: string; key: string | null }[];
}
