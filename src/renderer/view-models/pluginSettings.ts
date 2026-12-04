// A plugin's settings dialog as it's drawn (docs/plugins.md › Settings):
// the manifest's fields under their headings, each with what the form holds
// now. The form keeps every value as text; main makes numbers of them.

import type {
  PluginManifest,
  PluginSettingKind,
} from '../../shared/plugins/manifest';
import {
  pluginSettings,
  settingGroups,
  settingName,
  type PluginSettingValues,
} from '../../shared/plugins/settings';

/** The form's values, by key: text, a number as its digits. */
export type PluginSettingsForm = Record<string, string>;

/** What the dialog starts with: what's kept, else each field's default. */
export function pluginSettingsForm(
  manifest: Pick<PluginManifest, 'settings'>,
  stored: Readonly<PluginSettingValues> | undefined,
): PluginSettingsForm {
  const values = pluginSettings(manifest, stored);
  return Object.fromEntries(
    manifest.settings.map((field) => [
      field.key,
      values[field.key] === undefined ? '' : String(values[field.key]),
    ]),
  );
}

export interface PluginSettingFieldView {
  key: string;
  label: string;
  kind: PluginSettingKind;
  value: string;
  placeholder?: string;
  description?: string;
  /** Required and still empty. */
  missing: boolean;
  /** A `choice`'s options. */
  choices?: string[];
  /** Its choices have pictures: a Preview button beside it. */
  preview?: boolean;
  /** A `file`'s name in the plugin's folder. */
  fileName?: string;
  /** A template's names, each `{{name}}` with what it holds. */
  names?: { name: string; about: string }[];
}

export interface PluginSettingsView {
  /** The shown tab's fields under their headings (every field, without tabs). */
  groups: { heading: string | null; fields: PluginSettingFieldView[] }[];
  /** The dialog's tabs, in the manifest's order; fewer than two: none. */
  tabs: string[];
  /** The tab shown: the one asked for, else the first; none without tabs. */
  tab: string | null;
  /** They're kept for the open workspace alone (`settingsScope`). */
  perWorkspace: boolean;
  /** The labels of required fields still empty: Save waits for them. */
  missing: string[];
}

export function pluginSettingsView(
  manifest: Pick<PluginManifest, 'settings' | 'settingsScope'>,
  form: Readonly<PluginSettingsForm>,
  /** The tab picked; none: the first. */
  picked?: string | null,
): PluginSettingsView {
  const missing: string[] = [];
  // A field without a tab is on the first one named.
  const named = manifest.settings.flatMap((field) =>
    field.tab ? [field.tab] : [],
  );
  const first = named[0] ?? null;
  const tabOf = (field: { tab?: string }) => field.tab ?? first;
  const tabs = [...new Set(manifest.settings.map(tabOf))].filter(
    (one): one is string => one !== null,
  );
  const shown = picked && tabs.includes(picked) ? picked : tabs[0];
  const tab = tabs.length < 2 ? null : shown;
  const all = settingGroups(manifest).map(({ group, fields }) => ({
    tab: tabOf(fields[0]),
    heading: group,
    fields: fields.map((field): PluginSettingFieldView => {
      const value = form[field.key] ?? '';
      const empty = !value.trim();
      if (field.required && empty) missing.push(settingName(field));
      return {
        key: field.key,
        label: field.required ? `${field.label} *` : field.label,
        kind: field.kind,
        value,
        missing: !!field.required && empty,
        ...(field.placeholder ? { placeholder: field.placeholder } : {}),
        ...(field.description ? { description: field.description } : {}),
        ...(field.choices ? { choices: field.choices } : {}),
        ...(field.preview ? { preview: true } : {}),
        ...(field.file ? { fileName: field.file } : {}),
        ...(field.names
          ? {
              names: Object.entries(field.names).map(([name, about]) => ({
                name: `{{${name}}}`,
                about,
              })),
            }
          : {}),
      };
    }),
  }));
  const groups = all
    .filter((group) => tab === null || group.tab === tab)
    .map(({ heading, fields }) => ({ heading, fields }));
  return {
    groups,
    tabs: tab === null ? [] : tabs,
    tab,
    missing,
    perWorkspace: manifest.settingsScope === 'workspace',
  };
}
