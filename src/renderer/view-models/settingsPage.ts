// What Settings' rows say: sizes, statuses and test results as sentences.

import type { CommandResult, PlainCommandId } from '../../shared/commands';
import { SHORT_DAY_NAMES, type CalendarFeed } from '../../shared/calendar';
import {
  formatAgo,
  formatStorageSize,
  plural,
  sentenceCase,
} from '../../shared/format';
import { siteHost } from '../../shared/jira-connection';
import type { McpClient, McpStatus } from '../../shared/mcp';
import {
  MODULES_ALL,
  pageOn,
  settingsOn,
  type ModulesOn,
} from '../../shared/modules';
import { isAssistantPage, PAGE_NAMES } from '../../shared/pages';
import {
  isSettingsPageId,
  SETTINGS_ICONS,
  SETTINGS_NAV,
  sectionShown,
  settingsSection,
  type SettingsNavId,
  type Preferences,
  type SettingControl,
  type SettingOption,
  type SettingDetail,
  type SettingRow,
  type SettingsInfo,
  settingsGroupKey,
  type SettingsSearchHit,
  type SettingsSectionId,
} from '../../shared/settings';
import { weekOrder } from '../../shared/settings-rows';
import type { StoreMap } from '../../shared/stores';
import type { UpdateStatus } from '../../shared/updates';
import {
  revealLabel,
  type Platform,
  type ThemePreference,
} from '../../shared/window-frame';
import type { SettingsConfirm } from '../containers/SettingsConfirmContainer';
import type { SettingsAction } from '../presenters/SettingsActionsPresenter';
import type { SettingsDay } from '../presenters/SettingsDaysPresenter';
import type { SettingsNavEntry } from '../presenters/SettingsNavPresenter';
import type { SettingsPageGroup } from '../presenters/SettingsPagePresenter';
import type { IconName } from '../primitives';

/** The text a row's `detail` names, from the live settings info. */
export function detailText(
  detail: SettingDetail | undefined,
  info: SettingsInfo | undefined,
) {
  if (!detail || detail === 'none' || !info) return undefined;
  switch (detail) {
    case 'dbSize':
      return formatStorageSize(info.dbSize);
    case 'version':
      return info.buildDate
        ? `${info.version} (${info.buildDate})`
        : info.version;
  }
}

/** The server's line: listening, its error, starting, or off. */
export function mcpStatusLine(status: McpStatus, on: Preferences['mcpServer']) {
  if (!on) return { tone: 'muted' as const, text: 'Off' };
  if (status.listening) {
    return {
      tone: 'ok' as const,
      text: `Listening on 127.0.0.1:${status.port}`,
    };
  }
  if (status.error) return { tone: 'bad' as const, text: status.error };
  return { tone: 'muted' as const, text: 'Starting…' };
}

/** "Claude Code 1.0.4 · last used 2 minutes ago", or "Never used". */
export function mcpClientMeta(client: McpClient, now: number) {
  const reported = [client.reportedName, client.reportedVersion]
    .filter(Boolean)
    .join(' ');
  const used =
    client.lastUsedAt === null
      ? 'never used'
      : `last used ${formatAgo(client.lastUsedAt, now)}`;
  const line = reported ? `${reported} · ${used}` : used;
  // Turned off before every assistant shared one level: it stays off.
  return sentenceCase(client.access === 'off' ? `off · ${line}` : line);
}

/** The calendar feed's line: reading, what it found, or why it failed. */
export function feedStatusLine(feed: CalendarFeed, now: number) {
  if (!feed.connected) return { tone: 'muted' as const, text: 'No feed' };
  if (feed.reading) return { tone: 'muted' as const, text: 'Reading…' };
  if (feed.error) return { tone: 'bad' as const, text: feed.error };
  const days = feed.daysOff.length;
  const found = days
    ? `${plural(days, 'day off', 'days off')} found`
    : 'No days out of office';
  return {
    tone: 'ok' as const,
    text: feed.readAt
      ? `${found} · read ${formatAgo(feed.readAt, now)}`
      : found,
  };
}

/** The update's line: checking, up to date, what was found, how getting it goes. */
export function updateStatusLine(update: UpdateStatus, now: number) {
  const latest = update.latest?.version;
  // A build without a release key installs what GitHub serves unchecked.
  const unsigned = update.unsigned ? ' · unsigned build' : '';
  switch (update.state) {
    case 'idle':
      return { tone: 'muted' as const, text: 'Not checked yet' };
    case 'checking':
      return { tone: 'muted' as const, text: 'Checking…' };
    case 'current':
      return {
        tone: 'ok' as const,
        text: update.checkedAt
          ? `Up to date · checked ${formatAgo(update.checkedAt, now)}`
          : 'Up to date',
      };
    case 'available':
      return {
        tone: 'info' as const,
        text: `Relay ${latest} is available${unsigned}`,
      };
    case 'downloading':
      return {
        tone: 'muted' as const,
        text:
          update.progress === null
            ? 'Downloading…'
            : `Downloading… ${Math.round(update.progress * 100)}%`,
      };
    case 'ready':
      return {
        tone: 'ok' as const,
        text:
          update.method === 'install'
            ? `Relay ${latest} is ready${unsigned}`
            : `Relay ${latest} is in Downloads: quit Relay and replace it${unsigned}`,
      };
    case 'error':
      return {
        tone: 'bad' as const,
        text: update.error ?? 'Couldn’t update Relay',
      };
  }
}

/** Test connection, as the Model page shows it (kept by the modal). */
export interface ModelTest {
  testing: boolean;
  result?: CommandResult<'assistant.testConnection'>;
  /** Why the test itself couldn't run (no result, so whether a key is stored is unknown). */
  error?: string;
}

/** Test connection's line: a dot and a word, the detail below the label. */
export function modelTestLine(test: ModelTest) {
  if (test.testing) return { tone: 'muted' as const, text: 'Testing…' };
  if (test.error) {
    return { tone: 'bad' as const, text: 'Failed', detail: test.error };
  }
  const result = test.result;
  if (!result) return { tone: 'muted' as const, text: 'Not tested' };
  if (!result.ok) {
    return { tone: 'bad' as const, text: 'Failed', detail: result.error };
  }
  const count = result.models?.length ?? 0;
  return {
    tone: 'ok' as const,
    text: 'Connected',
    detail: count
      ? `${plural(count, 'model')} available.`
      : 'No models listed.',
  };
}

/** What every kind of row is given (`SettingsRowContainer`'s table). */
export interface SettingsRowProps<C extends SettingControl = SettingControl> {
  row: SettingRow;
  control: C;
  prefs: Preferences;
  info: SettingsInfo | undefined;
  now: number;
  match?: [number, number];
  flash: boolean;
  weekStartsOn: number;
  modelTest: ModelTest;
  onTestModel: () => void;
  onConfirm: (confirm: SettingsConfirm) => void;
  onShowSection: (section: string) => void;
}

/** The props of one kind of row. */
export type SettingsRowOf<T extends SettingControl['type']> = SettingsRowProps<
  Extract<SettingControl, { type: T }>
>;

/** A row's description and its live value in one line. */
export const describedWith = (
  description: string | undefined,
  detail: string | undefined,
) => [description, detail].filter(Boolean).join(' · ') || undefined;

/** What the update's row can do. */
export interface UpdateHandlers {
  check: () => void;
  download: () => void;
  install: () => void;
  openNotes: (url: string) => void;
}

/** What the update's row offers in each state. */
export function updateActions(
  update: UpdateStatus,
  handlers: UpdateHandlers,
  platform: Platform,
): SettingsAction[] {
  const check = { label: 'Check now', onClick: handlers.check };
  const latest = update.latest;
  const notes = latest && {
    label: 'What’s new',
    icon: 'arrow-up-right' as const,
    onClick: () => handlers.openNotes(latest.url),
  };
  switch (update.state) {
    case 'checking':
    case 'downloading':
      return [];
    case 'available':
      return [
        {
          label: update.method === 'page' ? 'Open release' : 'Download',
          onClick: handlers.download,
        },
        ...(notes ? [notes] : []),
      ];
    case 'ready':
      return [
        {
          label:
            update.method === 'install'
              ? 'Restart to update'
              : revealLabel(platform),
          onClick: handlers.install,
        },
      ];
    case 'error':
      return latest
        ? [{ label: 'Try again', onClick: handlers.download }]
        : [check];
    default:
      return [check];
  }
}

const THEMES: { id: ThemePreference; name: string }[] = [
  { id: 'system', name: 'System' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
  { id: 'custom', name: 'Custom' },
];

/** The theme cards, the one in use selected. */
export const themeChoices = (theme: ThemePreference) =>
  THEMES.map((t) => ({ ...t, selected: t.id === theme }));

/** Weekday chips in the week's order, those in `on` lit. */
export const weekDayChips = (
  weekStartsOn: number,
  on: readonly number[],
): SettingsDay[] =>
  weekOrder(weekStartsOn).map((day) => ({
    value: day,
    label: SHORT_DAY_NAMES[day],
    on: on.includes(day),
  }));

/** Who's connected, for the account row; none while nobody is. */
export function accountView(connection: StoreMap['jira.connection']) {
  if (connection.status !== 'connected') return undefined;
  return {
    name: connection.account.name,
    avatarUrl: connection.account.avatarUrl,
    site: siteHost(connection.site.url, connection.site.name),
  };
}

/** A destructive row's question: the button, less its `…`, confirms it. */
export const dangerConfirm = (
  label: string,
  control: { label: string; confirm: string; command: PlainCommandId },
): SettingsConfirm => ({
  title: `${label}?`,
  detail: control.confirm,
  confirmLabel: control.label.replace(/…$/, ''),
  call: { id: control.command },
});

// ── The modal: its sections, search and page ────────────────────────────

/** A settings sidebar row: a section's name and icon, or a page's that lives there. */
function navEntry(id: SettingsNavId): SettingsNavEntry {
  if (isSettingsPageId(id)) {
    const page = PAGE_NAMES[id];
    return { id, label: page.title, icon: page.icon as IconName };
  }
  return {
    id,
    label: settingsSection(id).title,
    icon: SETTINGS_ICONS[id] as IconName,
  };
}

/**
 * Only its module's while it's on (Settings › Features); Skills goes with
 * the model, as its page does (`isAssistantPage`).
 */
const navShown = (
  id: SettingsNavId,
  assistantOn: boolean,
  modules: ModulesOn,
) => settingsOn(modules, id) && (assistantOn || !isAssistantPage(id));

/**
 * The settings sidebar: its sections and the pages that live in Settings,
 * grouped. A section with no row shown now (`shown`; Trusted sites before
 * its first site) is left out.
 */
export function settingsNav({
  assistantOn = true,
  modules = MODULES_ALL,
  shown = () => true,
  empty = [],
  active,
}: {
  assistantOn?: boolean;
  modules?: ModulesOn;
  shown?: (row: SettingRow) => boolean;
  /**
   * Pages with nothing in them yet (Errors, Captures): left out, but for
   * the one shown. They open from their badge and ⌘K all the same.
   */
  empty?: readonly SettingsNavId[];
  active?: SettingsNavId;
} = {}) {
  return SETTINGS_NAV.map((group) => ({
    name: group.name,
    items: group.items
      .filter(
        (id) =>
          navShown(id, assistantOn, modules) &&
          (id === active || !empty.includes(id)) &&
          (isSettingsPageId(id) || sectionShown(settingsSection(id), shown)),
      )
      .map(navEntry),
  }));
}

/**
 * Where a search result goes: its section, scrolled to its group or row,
 * or a page that lives in Settings.
 */
export interface SettingsTarget {
  section: SettingsNavId;
  /** A group's key on the page (`settingsGroupKey`). */
  group?: string;
  /** A row's id: pulsed once there. */
  row?: string;
}

/** One line of the sidebar's search results, as Linear lists them. */
export interface SettingsResult extends SettingsTarget {
  key: string;
  kind: 'section' | 'group' | 'row';
  label: string;
  /** A section's icon; its groups and rows sit under its label. */
  icon?: IconName;
}

/**
 * A search's results as the sidebar lists them, in its order: each section
 * that matched or holds a match, then under it its groups whose title
 * matched and its rows that did, in page order; and each page that lives
 * in Settings whose name or group matched.
 */
export function settingsResults(
  hits: SettingsSearchHit[],
  query = '',
  {
    assistantOn = true,
    modules = MODULES_ALL,
  }: { assistantOn?: boolean; modules?: ModulesOn } = {},
): SettingsResult[] {
  // In the sidebar's order: a page that lives in Settings matches on its
  // name or its group's (Automation lists Rules, Playbooks and Skills).
  const text = query.trim().toLowerCase();
  const bySection = new Map(hits.map((hit) => [hit.section.id, hit]));
  const order: SettingsNavId[] = [
    ...SETTINGS_NAV.flatMap((group) =>
      group.items.filter(
        (id) =>
          (!isSettingsPageId(id) && settingsOn(modules, id)) ||
          (!!text &&
            navShown(id, assistantOn, modules) &&
            (PAGE_NAMES[id].title.toLowerCase().includes(text) ||
              group.name.toLowerCase().includes(text))),
      ),
    ),
    // Off the sidebar (Licenses): after the rest.
    ...hits
      .map((hit) => hit.section.id)
      .filter((id) => !SETTINGS_NAV.some((g) => g.items.includes(id))),
  ];
  return order.flatMap((id): SettingsResult[] => {
    if (isSettingsPageId(id)) {
      const entry = navEntry(id);
      return [
        {
          key: id,
          kind: 'section',
          section: id,
          label: entry.label,
          icon: entry.icon,
        },
      ];
    }
    const hit = bySection.get(id);
    return hit ? sectionResults(hit) : [];
  });
}

/** One section's results: its heading, then its matching groups and rows. */
function sectionResults({
  section,
  groups,
}: SettingsSearchHit): SettingsResult[] {
  return [
    {
      key: section.id,
      kind: 'section' as const,
      section: section.id,
      label: section.title,
      icon: SETTINGS_ICONS[section.id] as IconName,
    },
    ...groups.flatMap((group) => [
      ...(group.hit
        ? [
            {
              key: `${section.id}/${group.key}`,
              kind: 'group' as const,
              section: section.id,
              group: group.key,
              label: group.title,
            },
          ]
        : []),
      ...group.rows.map((row) => ({
        key: `${section.id}/${row.id}`,
        kind: 'row' as const,
        section: section.id,
        row: row.id,
        label: row.label,
      })),
    ]),
  ];
}

/** A page that fills itself instead of listing rows. */
export type SettingsBarePage = 'shortcuts' | 'licenses';

/** A group of the page: its rows on a card, or a page of its own. */
export type SettingsGroupView = Omit<SettingsPageGroup, 'rows' | 'bare'> &
  ({ rows: SettingRow[] } | { bare: SettingsBarePage });

export interface SettingsPageView {
  title: string;
  description?: string;
  groups: SettingsGroupView[];
}

/** A group that is one page-filling editor (the keymap), drawn bare. */
const barePageOf = (rows: SettingRow[]): SettingsBarePage | undefined =>
  rows.length === 1 && rows[0].control.type === 'shortcuts'
    ? 'shortcuts'
    : undefined;

/** A section's page: its groups, a page-filling editor's drawn bare. */
export function sectionPage(section: SettingsSectionId): SettingsPageView {
  const page = settingsSection(section);
  if (page.id === 'licenses') {
    return {
      title: page.title,
      description: page.description,
      groups: [{ key: 'licenses', bare: 'licenses' }],
    };
  }
  return {
    title: page.title,
    description: page.description,
    groups: page.groups.map((group, index) => {
      const key = settingsGroupKey(index, group.title);
      const bare = barePageOf(group.rows);
      return bare
        ? { key, title: group.title || undefined, bare }
        : {
            key,
            title: group.title || undefined,
            crumb: group.note && `· ${group.note}`,
            rows: group.rows,
          };
    }),
  };
}

/** When a search finds nothing: the sidebar's line. */
export const noSettingsFound = (query: string) =>
  `No settings match “${query.trim()}”`;

/** A setting that is on or off, as a `Segmented` (the MCP server, a plugin). */
export const ON_OFF = [
  { value: 'off', label: 'Off' },
  { value: 'on', label: 'On' },
] as const;

/**
 * A select's options: of a page select (Open to), only the pages whose
 * feature is on, and the one chosen whatever (it shows, never a blank).
 */
export function selectOptions(
  control: Extract<SettingControl, { type: 'select' }>,
  value: unknown,
  modules: ModulesOn | undefined,
): SettingOption[] {
  if (!control.pageOptions) return control.options;
  return control.options.filter(
    (option) =>
      option.value === value ||
      typeof option.value !== 'string' ||
      pageOn(modules, option.value),
  );
}
