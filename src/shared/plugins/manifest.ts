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
  /**
   * It runs before the plugin's settings are set up (`"setup": false`):
   * it reads none of them. Default: it asks for them first.
   */
  withoutSetup?: true;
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

/** How a setting is drawn in the plugin's settings dialog. */
export type PluginSettingKind =
  | 'text'
  | 'multiline'
  | 'number'
  | 'choice'
  | 'file';

/**
 * One field of a plugin's settings dialog, which Relay draws from the
 * manifest (docs/plugins.md › Settings). A `file` is one the user puts in
 * the plugin's folder by its name (`file`): the dialog opens the folder, and
 * Relay hands the plugin the file's text ('' while it isn't there).
 */
export interface PluginSettingField {
  /** Unique within the plugin: `issuer.name`. */
  key: string;
  label: string;
  kind: PluginSettingKind;
  /** The heading it's under in the dialog; fields of a group stay together. */
  group?: string;
  /**
   * The dialog's tab it's on (`Template`); a field without one is on the
   * first tab. One tab, or none named: no tabs.
   */
  tab?: string;
  /** A line under it. */
  description?: string;
  placeholder?: string;
  /** A `choice`'s options. */
  choices?: string[];
  /**
   * A `choice` whose choices have pictures (templates): the dialog's Preview
   * shows them in Relay's viewer. The plugin's module draws each as a page
   * (`previews[key]`), Relay renders and keeps the pictures.
   */
  preview?: boolean;
  /** A `file`'s name in the plugin's folder: `template.html`. */
  file?: string;
  /** The value before the user sets one. */
  default?: string | number;
  /** The plugin's commands wait until it's set: the dialog asks first. */
  required?: boolean;
  /**
   * A `file` template's names, each with what it holds: the dialog lists
   * them under the field (`{{issuer.name}}`).
   */
  names?: Record<string, string>;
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
  /** Its settings dialog's fields, in order; none: it has no settings. */
  settings: PluginSettingField[];
  /**
   * Where its settings and what it keeps (`relay.data`) are: `app` (none
   * said) once for the app, whichever account shows; `workspace` in each
   * account's own database, so each Jira workspace has its own and a new
   * one starts empty.
   */
  settingsScope?: 'app' | 'workspace';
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
const SETTING_KEY = /^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)*$/;
const SETTING_KINDS: PluginSettingKind[] = [
  'text',
  'multiline',
  'number',
  'choice',
  'file',
];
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

const optionalText = (value: unknown, field: string) =>
  value === undefined ? undefined : text(value, field);

/** A file's name alone: no folder, not hidden. */
const FILE_NAME = /^[\w][\w .()-]*$/;

/** One field of the settings dialog, checked. */
function settingOf(raw: unknown, index: number): PluginSettingField {
  const where = `settings[${index}]`;
  if (!isRecord(raw)) throw new Error(`${where} must be an object.`);
  const key = text(raw.key, `${where}.key`);
  if (!SETTING_KEY.test(key))
    throw new Error(`${where}.key must be words joined by dots: ${key}`);
  const kind = raw.kind ?? 'text';
  if (!SETTING_KINDS.includes(kind as PluginSettingKind))
    throw new Error(
      `${where}.kind must be one of ${SETTING_KINDS.join(', ')}.`,
    );
  const choices =
    raw.choices === undefined
      ? undefined
      : listOf(raw.choices, `${where}.choices`).map((choice, at) =>
          text(choice, `${where}.choices[${at}]`),
        );
  if (kind === 'choice' && !choices?.length)
    throw new Error(`${where} is a choice with no choices.`);
  if (raw.preview === true && kind !== 'choice')
    throw new Error(`${where}: only a choice has previews.`);
  const file = optionalText(raw.file, `${where}.file`);
  if (kind === 'file' && !file)
    throw new Error(`${where} is a file with no file name.`);
  if (file !== undefined && !FILE_NAME.test(file))
    throw new Error(`${where}.file must be a file's name: ${file}`);
  const fallback = raw.default;
  if (
    fallback !== undefined &&
    !(kind === 'number'
      ? typeof fallback === 'number' && Number.isFinite(fallback)
      : typeof fallback === 'string' && kind !== 'file')
  )
    throw new Error(`${where}.default doesn’t suit a ${String(kind)}.`);
  if (
    kind === 'choice' &&
    fallback !== undefined &&
    !choices!.includes(String(fallback))
  )
    throw new Error(`${where}.default is none of its choices.`);
  if (raw.names !== undefined && !isRecord(raw.names))
    throw new Error(`${where}.names must name each with what it holds.`);
  const names = raw.names
    ? Object.fromEntries(
        Object.entries(raw.names).map(([name, about]) => [
          name,
          text(about, `${where}.names.${name}`),
        ]),
      )
    : undefined;
  const group = optionalText(raw.group, `${where}.group`);
  const tab = optionalText(raw.tab, `${where}.tab`);
  const description = optionalText(raw.description, `${where}.description`);
  const placeholder = optionalText(raw.placeholder, `${where}.placeholder`);
  return {
    key,
    label: text(raw.label, `${where}.label`),
    kind: kind as PluginSettingKind,
    ...(group ? { group } : {}),
    ...(tab ? { tab } : {}),
    ...(description ? { description } : {}),
    ...(placeholder ? { placeholder } : {}),
    ...(choices ? { choices } : {}),
    ...(raw.preview === true ? { preview: true } : {}),
    ...(kind === 'file' ? { file } : {}),
    ...(fallback === undefined ? {} : { default: fallback as string | number }),
    ...(raw.required === true ? { required: true } : {}),
    ...(names ? { names } : {}),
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
    ...(raw.setup === false ? { withoutSetup: true as const } : {}),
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
  const settings = listOf(raw.settings, 'settings').map(settingOf);
  const keys = new Set<string>();
  for (const { key } of settings) {
    if (keys.has(key)) throw new Error(`Two settings are keyed ${key}.`);
    keys.add(key);
  }
  const scope = raw.settingsScope;
  if (scope !== undefined && scope !== 'app' && scope !== 'workspace')
    throw new Error('settingsScope is app or workspace.');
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
    settings,
    ...(scope === 'workspace' ? { settingsScope: scope } : {}),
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
 * What the user granted, never more than the manifest asks for: off until
 * turned on in Settings › Plugins, those Relay ships too.
 */
export function grantedAccess(
  manifest: Pick<PluginManifest, 'access'>,
  chosen: AccessLevel | undefined,
): AccessLevel {
  if (!chosen || chosen === 'off') return 'off';
  return chosen === 'read-write' && manifest.access === 'read'
    ? 'read'
    : chosen;
}

/** A plugin as Settings and the slots see it: its manifest and what it got. */
export interface PluginInfo {
  manifest: PluginManifest;
  access: AccessLevel;
  /** It ships with Relay (examples/): off until turned on, as any plugin; never in the plugins folder. */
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
