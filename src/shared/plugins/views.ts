// A plugin's views (docs/plugins.md › Views): a page a plugin fills from one
// of its commands, as Raycast's `List`. The command returns sections of
// rows, issues or plain ones, with actions and a detail (Markdown and
// key/value pairs); Relay draws them with its own list, rows, menus, keys
// and panel. `pluginViewOf` keeps only that shape: nothing else a plugin
// returns reaches a view.

import type { Issue } from '../data/models';
import type { PluginBadge, PluginTone } from './slots';

/** A page's id for a view: `plugin:issue-tools.stale`. */
export const PLUGIN_VIEW_PAGE = 'plugin:';
export const pluginViewPage = (view: string) => PLUGIN_VIEW_PAGE + view;

/** The view (`<plugin>.<name>`) a page shows, or null. */
export const viewOfPage = (page: string) =>
  page.startsWith(PLUGIN_VIEW_PAGE) && page.length > PLUGIN_VIEW_PAGE.length
    ? page.slice(PLUGIN_VIEW_PAGE.length)
    : null;

/** A view as its manifest names it. */
export interface PluginViewSpec {
  /** Unique among its views; the app's id is `<plugin>.<name>`. */
  name: string;
  title: string;
  /** A Lucide icon's name, for the sidebar and ⌘K. */
  icon: string;
  /** The plugin command that fills it, by `name`. */
  command: string;
}

/** What the view's command gets as its context. */
export interface PluginViewContext {
  /** The filter's choice, when the view has one. */
  filter?: string;
}

/** What an action's command gets as its context: the row it ran on. */
export interface PluginRowContext {
  view: string;
  row: string;
  /** The row's issue, as the issue slots name them. */
  keys: string[];
}

/**
 * Something a row does: one of the plugin's commands, run with the row as
 * its context and these params. The first is Enter's; `key` (a letter) is
 * ⌥ and that letter on the row.
 */
export interface PluginViewAction {
  title: string;
  /** A command of the same plugin, by `name`. */
  command: string;
  params?: Record<string, unknown>;
  key?: string;
}

/** What the right panel shows for the row: Markdown, then key/value pairs. */
export interface PluginViewDetail {
  markdown?: string;
  fields: { label: string; value: string }[];
}

export interface PluginViewRow {
  /** Unique in the view. */
  id: string;
  title: string;
  subtitle?: string;
  /** An issue the app holds is drawn as My work's row and opens on Enter. */
  issueKey?: string;
  /** A pill after the title. */
  badge?: PluginBadge;
  /** More words the search finds it by. */
  keywords: string[];
  actions: PluginViewAction[];
  detail?: PluginViewDetail;
}

export interface PluginViewSection {
  /** Unique in the view. */
  id: string;
  /** None: its rows show without a header (a view of one section). */
  title?: string;
  rows: PluginViewRow[];
}

/** A one-of filter over the view: picking one runs its command again. */
export interface PluginViewFilter {
  label: string;
  options: { value: string; label: string }[];
  value: string;
}

export interface PluginView {
  sections: PluginViewSection[];
  /** Said when there are no rows. */
  empty?: string;
  /** The search field's placeholder. */
  search: string;
  filter?: PluginViewFilter;
}

/** A view as main hands it to a window: with the stored issues its rows name. */
export interface PluginViewData extends PluginView {
  issues: Record<string, Issue>;
}

const MAX_SECTIONS = 20;
const MAX_ROWS = 500;
const MAX_ACTIONS = 8;
const MAX_FIELDS = 30;
const MAX_MARKDOWN = 20_000;
const NAME = /^[a-z][a-zA-Z0-9]*$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$|^D-\d+$/;
const TONES: PluginTone[] = ['neutral', 'good', 'warn', 'bad', 'info'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function line(value: unknown, max = 200): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value))
    value = String(value);
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

const list = (value: unknown, max: number) =>
  (Array.isArray(value) ? value : []).slice(0, max);

/** Plain data only: what JSON keeps, so params cross to main as they are. */
function paramsOf(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value)) return undefined;
  try {
    const text = JSON.stringify(value);
    return text.length <= 10_000
      ? (JSON.parse(text) as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function actionOf(raw: unknown): PluginViewAction | null {
  if (!isRecord(raw)) return null;
  const title = line(raw.title, 60);
  const command = line(raw.command, 60);
  if (!title || !command || !NAME.test(command)) return null;
  const params = paramsOf(raw.params);
  const key =
    typeof raw.key === 'string' && /^[a-z]$/i.test(raw.key)
      ? raw.key.toLowerCase()
      : undefined;
  return {
    title,
    command,
    ...(params ? { params } : {}),
    ...(key ? { key } : {}),
  };
}

function detailOf(raw: unknown): PluginViewDetail | undefined {
  if (!isRecord(raw)) return undefined;
  const markdown =
    typeof raw.markdown === 'string' && raw.markdown.trim()
      ? raw.markdown.slice(0, MAX_MARKDOWN)
      : undefined;
  const fields = list(raw.fields, MAX_FIELDS).flatMap((field) => {
    if (!isRecord(field)) return [];
    const label = line(field.label, 60);
    const value = line(field.value);
    return label && value ? [{ label, value }] : [];
  });
  if (!markdown && fields.length === 0) return undefined;
  return { ...(markdown ? { markdown } : {}), fields };
}

function rowOf(raw: unknown, seen: Set<string>): PluginViewRow | null {
  if (!isRecord(raw)) return null;
  const title = line(raw.title);
  const issueKey = line(raw.issueKey, 40);
  const key = issueKey && ISSUE_KEY.test(issueKey) ? issueKey : undefined;
  const id = line(raw.id, 100) ?? key ?? title;
  if (!title || !id || seen.has(id)) return null;
  seen.add(id);
  const subtitle = line(raw.subtitle);
  const badgeText = isRecord(raw.badge) ? line(raw.badge.text, 24) : undefined;
  const tone = isRecord(raw.badge) ? raw.badge.tone : undefined;
  const actions = list(raw.actions, MAX_ACTIONS)
    .map(actionOf)
    .filter((action): action is PluginViewAction => action !== null);
  const detail = detailOf(raw.detail);
  return {
    id,
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(key ? { issueKey: key } : {}),
    ...(badgeText
      ? {
          badge: {
            text: badgeText,
            tone: TONES.includes(tone as PluginTone)
              ? (tone as PluginTone)
              : 'neutral',
          },
        }
      : {}),
    keywords: list(raw.keywords, 20).flatMap((word) => {
      const text = line(word, 60);
      return text ? [text] : [];
    }),
    actions,
    ...(detail ? { detail } : {}),
  };
}

function filterOf(
  raw: unknown,
  chosen: string | undefined,
): PluginViewFilter | undefined {
  if (!isRecord(raw)) return undefined;
  const label = line(raw.label, 40);
  const options = list(raw.options, 50).flatMap((option) => {
    if (!isRecord(option)) return [];
    const value = line(option.value, 100);
    const text = line(option.label, 60) ?? value;
    return value && text ? [{ value, label: text }] : [];
  });
  if (!label || options.length === 0) return undefined;
  const pick = (value: unknown) =>
    options.find((option) => option.value === value)?.value;
  return {
    label,
    options,
    value: pick(raw.value) ?? pick(chosen) ?? options[0].value,
  };
}

/**
 * A view as its command returned it: `{ sections: [{ title, rows }] }`, or
 * `{ rows }` for one section; kept to its shape, at most 500 rows, ids
 * unique, issue keys checked, unknown tones neutral.
 */
export function pluginViewOf(value: unknown, chosen?: string): PluginView {
  const raw = isRecord(value) ? value : {};
  const given = Array.isArray(raw.sections)
    ? raw.sections
    : [{ rows: raw.rows }];
  const seen = new Set<string>();
  const sectionIds = new Set<string>();
  let left = MAX_ROWS;
  const sections = list(given, MAX_SECTIONS).flatMap(
    (section, index): PluginViewSection[] => {
      if (!isRecord(section)) return [];
      const rows = list(section.rows, left)
        .map((row) => rowOf(row, seen))
        .filter((row): row is PluginViewRow => row !== null);
      left -= rows.length;
      const title = line(section.title, 80);
      let id = line(section.id, 60) ?? title ?? `section-${index}`;
      if (sectionIds.has(id)) id = `${id}-${index}`;
      sectionIds.add(id);
      return rows.length ? [{ id, ...(title ? { title } : {}), rows }] : [];
    },
  );
  const empty = line(raw.empty);
  const filter = filterOf(raw.filter, chosen);
  return {
    sections,
    ...(empty ? { empty } : {}),
    search: line(raw.search, 60) ?? 'Search',
    ...(filter ? { filter } : {}),
  };
}

/** The issue keys a view's rows name. */
export const pluginViewKeys = (view: PluginView) => [
  ...new Set(
    view.sections.flatMap((section) =>
      section.rows.flatMap((row) => (row.issueKey ? [row.issueKey] : [])),
    ),
  ),
];

/**
 * The rows whose words hold every word typed (title, subtitle, issue key,
 * keywords, the stored issue's summary), in their sections; sections left
 * empty go.
 */
export function searchPluginView<V extends PluginView>(
  view: V,
  text: string,
  issues: Record<string, Pick<Issue, 'summary'>> = {},
): V {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return view;
  const matches = (row: PluginViewRow) => {
    const hay = [
      row.title,
      row.subtitle ?? '',
      row.issueKey ?? '',
      row.issueKey ? (issues[row.issueKey]?.summary ?? '') : '',
      ...row.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return words.every((word) => hay.includes(word));
  };
  return {
    ...view,
    sections: view.sections.flatMap((section) => {
      const rows = section.rows.filter(matches);
      return rows.length ? [{ ...section, rows }] : [];
    }),
  };
}
