// A plugin's settings (docs/plugins.md › Settings): the values the user
// keeps in its settings dialog, which Relay draws from the manifest's
// `settings`. Pure, so main, the dialog and tests read them the same way.

import type { PluginManifest, PluginSettingField } from './manifest';

/** A setting's value: text (a `file`'s, as the plugin gets it, is the file's), or a number. */
export type PluginSettingValue = string | number;

/** A plugin's settings, by key. */
export type PluginSettingValues = Record<string, PluginSettingValue>;

/** How much a plugin may keep of its own (`relay.data`), as JSON. */
export const PLUGIN_DATA_LIMIT = 64 * 1024;

/** A field's value as stored, else its default ('' or none). */
function valueOf(
  field: PluginSettingField,
  stored: Readonly<PluginSettingValues> | undefined,
): PluginSettingValue | undefined {
  const value = stored?.[field.key];
  // A file is in the plugin's folder: main reads it as it runs.
  if (field.kind === 'file') return undefined;
  if (field.kind === 'number')
    return typeof value === 'number' && Number.isFinite(value)
      ? value
      : field.default;
  if (typeof value !== 'string') return field.default ?? '';
  if (field.kind === 'choice' && !field.choices?.includes(value))
    return field.default ?? field.choices?.[0] ?? '';
  return value;
}

/**
 * Every field's value: the stored one when it suits the field, else its
 * default. A number with neither is left out.
 */
export function pluginSettings(
  manifest: Pick<PluginManifest, 'settings'>,
  stored: Readonly<PluginSettingValues> | undefined,
): PluginSettingValues {
  const values: PluginSettingValues = {};
  for (const field of manifest.settings) {
    const value = valueOf(field, stored);
    if (value !== undefined) values[field.key] = value;
  }
  return values;
}

/**
 * What a window's save holds, kept to the manifest's fields and their kinds:
 * text trimmed at the ends (a multi-line one keeps its lines), a number only
 * when it's one.
 */
export function cleanPluginSettings(
  manifest: Pick<PluginManifest, 'settings'>,
  raw: Readonly<Record<string, unknown>>,
): PluginSettingValues {
  const values: PluginSettingValues = {};
  for (const field of manifest.settings) {
    const value = raw[field.key];
    if (field.kind === 'number') {
      const number =
        typeof value === 'string' && value.trim() !== ''
          ? Number(value)
          : value;
      if (typeof number === 'number' && Number.isFinite(number))
        values[field.key] = number;
      continue;
    }
    if (typeof value !== 'string' || field.kind === 'file') continue;
    if (field.kind === 'choice' && !field.choices?.includes(value)) continue;
    values[field.key] = value.trim();
  }
  return values;
}

/** The required fields still empty: the dialog asks for these before a command runs. */
export function missingSettings(
  manifest: Pick<PluginManifest, 'settings'>,
  stored: Readonly<PluginSettingValues> | undefined,
): PluginSettingField[] {
  const values = pluginSettings(manifest, stored);
  return manifest.settings.filter(
    (field) =>
      field.required &&
      (values[field.key] === undefined ||
        String(values[field.key]).trim() === ''),
  );
}

/** Its fields under their headings, in the manifest's order of first mention. */
export function settingGroups(
  manifest: Pick<PluginManifest, 'settings'>,
): { group: string | null; fields: PluginSettingField[] }[] {
  const groups: { group: string | null; fields: PluginSettingField[] }[] = [];
  for (const field of manifest.settings) {
    const group = field.group ?? null;
    const known = groups.find((one) => one.group === group);
    if (known) known.fields.push(field);
    else groups.push({ group, fields: [field] });
  }
  return groups;
}

/** A field as a list of what's missing names it: `Bill to: Name`. */
export const settingName = (field: PluginSettingField) =>
  field.group ? `${field.group}: ${field.label}` : field.label;
