// The places a plugin may fill (docs/plugins.md › Slots). A slot says what the
// app draws there and what it hands the command a contribution runs: its
// context, explicit targets, so the command also runs without a window.
// Some slots draw what the command returns (a rail section, row badges, a
// copied text): `PluginSlotResults` says what, and `slotResultOf` keeps
// only that, so nothing a plugin returns reaches a view unchecked.

import type { CalendarRange } from '../calendar';

export interface PluginSlotContexts {
  /**
   * The Timesheet's header: a tool button that folds into ⋯. `days` are the
   * dates the view shows (YYYY-MM-DD): the day; the week's working days
   * plus any other day with a worklog; or every day of the month.
   */
  'timesheet.header': { range: CalendarRange; date: string; days: string[] };
  /** An issue's menu (right-click, ⋯): a row after its own actions. */
  'issue.menu': { keys: string[] };
  /** The menu of several selected issues: a row acting on all of them. */
  'selection.menu': { keys: string[] };
  /** A section on an issue's rail, drawn from what the command returns. */
  'issue.rail': { key: string };
  /** A short badge on issue rows: the command answers the rows shown, in one call. */
  'list.rowBadge': { keys: string[] };
  /** An item in the window's status bar (the sidebar's foot): text, icon, command. */
  statusBar: Record<string, never>;
  /** A section on the Today page, drawn from what the command returns. */
  'today.section': { date: string };
  /** Copy as ▸ in the issue menus and ⌘K: the command returns the text copied. */
  'copy.transform': { keys: string[] };
}

export type PluginSlotId = keyof PluginSlotContexts;

/** Every slot, with a line on what it draws. */
export const PLUGIN_SLOTS: Record<PluginSlotId, string> = {
  'timesheet.header': 'A button in the Timesheet’s header',
  'issue.menu': 'A row in an issue’s menu',
  'selection.menu': 'A row in the menu of several selected issues',
  'issue.rail': 'A section on an issue’s rail',
  'list.rowBadge': 'A badge on issue rows',
  statusBar: 'An item in the status bar',
  'today.section': 'A section on the Today page',
  'copy.transform': 'A format under Copy as',
};

/** `HeaderItem` priorities: below the header's own buttons (0) for `low`. */
export const HEADER_PRIORITY = { low: -10, normal: 0, high: 10 } as const;

/** A badge's or row's colour, by meaning; Relay picks the colour. */
export type PluginTone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';
const TONES: PluginTone[] = ['neutral', 'good', 'warn', 'bad', 'info'];

/** One line of a section: a title, maybe a detail, maybe an issue it opens. */
export interface PluginSectionRow {
  title: string;
  detail?: string;
  /** Opens this issue when picked. */
  issueKey?: string;
  tone?: PluginTone;
}

/** A section a plugin fills (`issue.rail`, `today.section`): Relay draws it. */
export interface PluginSection {
  /** Key/value pairs, drawn as the rail's fields. */
  fields: { label: string; value: string }[];
  rows: PluginSectionRow[];
  /** Said when there are no fields or rows. */
  empty?: string;
}

/** A row badge: a word or two, and its tone. */
export interface PluginBadge {
  text: string;
  tone: PluginTone;
}

export interface PluginSlotResults {
  'issue.rail': PluginSection;
  'today.section': PluginSection;
  /** By issue key; a key left out has no badge. */
  'list.rowBadge': Record<string, PluginBadge>;
  'copy.transform': string;
}

/** The slots that draw what their command returns. */
export type PluginResultSlot = keyof PluginSlotResults;

const MAX_ROWS = 50;
const MAX_TEXT = 200;
const MAX_BADGE = 24;
const MAX_COPY = 100_000;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$|^D-\d+$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Plain text of at most `max` characters, or undefined. */
function textOf(value: unknown, max = MAX_TEXT): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value))
    value = String(value);
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

const toneOf = (value: unknown): PluginTone =>
  TONES.includes(value as PluginTone) ? (value as PluginTone) : 'neutral';

function sectionOf(value: unknown): PluginSection {
  const raw = isRecord(value) ? value : {};
  const list = (items: unknown) =>
    (Array.isArray(items) ? items : []).slice(0, MAX_ROWS).filter(isRecord);
  const fields = list(raw.fields).flatMap((field) => {
    const label = textOf(field.label, 60);
    const value = textOf(field.value);
    return label && value ? [{ label, value }] : [];
  });
  const rows = list(raw.rows).flatMap((row): PluginSectionRow[] => {
    const title = textOf(row.title);
    if (!title) return [];
    const detail = textOf(row.detail);
    const issueKey = textOf(row.issueKey, 40);
    return [
      {
        title,
        ...(detail ? { detail } : {}),
        ...(issueKey && ISSUE_KEY.test(issueKey) ? { issueKey } : {}),
        ...(row.tone === undefined ? {} : { tone: toneOf(row.tone) }),
      },
    ];
  });
  const empty = textOf(raw.empty);
  return { fields, rows, ...(empty ? { empty } : {}) };
}

function badgesOf(value: unknown): Record<string, PluginBadge> {
  if (!isRecord(value)) return {};
  const badges: Record<string, PluginBadge> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!ISSUE_KEY.test(key)) continue;
    const text = textOf(isRecord(raw) ? raw.text : raw, MAX_BADGE);
    if (!text) continue;
    badges[key] = { text, tone: toneOf(isRecord(raw) ? raw.tone : undefined) };
  }
  return badges;
}

/**
 * What a command returned, as the slot draws it: only the shape the slot
 * takes, text trimmed and cut, anything else dropped. A plugin's result
 * never reaches a view any other way.
 */
export function slotResultOf<S extends PluginResultSlot>(
  slot: S,
  value: unknown,
): PluginSlotResults[S] {
  switch (slot) {
    case 'issue.rail':
    case 'today.section':
      return sectionOf(value) as PluginSlotResults[S];
    case 'list.rowBadge':
      return badgesOf(value) as PluginSlotResults[S];
    case 'copy.transform':
      return (
        typeof value === 'string' ? value.slice(0, MAX_COPY) : ''
      ) as PluginSlotResults[S];
  }
}

// Settings › Plugins: a plugin's settings, described as fields in its
// manifest and drawn with the app's own controls. A secret goes to the
// system keychain through main; the rest is preference `pluginSettings`.

export type PluginSettingField =
  | {
      key: string;
      label: string;
      type: 'text';
      default?: string;
      placeholder?: string;
    }
  | { key: string; label: string; type: 'toggle'; default?: boolean }
  | {
      key: string;
      label: string;
      type: 'choice';
      options: { value: string; label: string }[];
      default?: string;
    }
  /** Write-only: Relay never shows it again, only whether one is stored. */
  | { key: string; label: string; type: 'secret' };

export type PluginSettingType = PluginSettingField['type'];

/** A setting's value as stored (a secret's is never here). */
export type PluginSettingValue = string | boolean;

/** Each field's value: what's stored, else its default; secrets left out. */
export function pluginSettingValues(
  fields: readonly PluginSettingField[],
  stored: Record<string, PluginSettingValue> | undefined,
): Record<string, PluginSettingValue> {
  const values: Record<string, PluginSettingValue> = {};
  for (const field of fields) {
    if (field.type === 'secret') continue;
    const value = stored?.[field.key];
    if (field.type === 'toggle')
      values[field.key] =
        typeof value === 'boolean' ? value : (field.default ?? false);
    else if (field.type === 'choice')
      values[field.key] =
        typeof value === 'string' &&
        field.options.some((option) => option.value === value)
          ? value
          : (field.default ?? field.options[0]?.value ?? '');
    else
      values[field.key] =
        typeof value === 'string' ? value : (field.default ?? '');
  }
  return values;
}

/** A value for this field, or why not. */
export function checkPluginSetting(
  field: PluginSettingField,
  value: unknown,
): PluginSettingValue {
  switch (field.type) {
    case 'toggle':
      if (typeof value !== 'boolean')
        throw new Error(`${field.label} is on or off.`);
      return value;
    case 'choice':
      if (!field.options.some((option) => option.value === value))
        throw new Error(`${field.label} has no choice ${String(value)}.`);
      return value as string;
    case 'text':
      if (typeof value !== 'string') throw new Error(`${field.label} is text.`);
      return value.slice(0, 2000);
    case 'secret':
      throw new Error(`${field.label} is a secret: it goes to the keychain.`);
  }
}
