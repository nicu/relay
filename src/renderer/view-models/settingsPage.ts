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
  searchGroups,
  SETTINGS_NAV,
  settingsSection,
  type Preferences,
  type SettingControl,
  type SettingDetail,
  type SettingRow,
  type SettingsInfo,
  type SettingsSearchResults,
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
import type { SettingsSelectOption } from '../containers/SettingsSelectContainer';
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

/** The attachment cache's size: "12 MB · 3 files", or "Empty". */
export function attachmentCacheText(info: SettingsInfo | undefined) {
  if (!info) return undefined;
  const { bytes, files } = info.attachmentCache;
  return files === 0
    ? 'Empty'
    : `${formatStorageSize(bytes)} · ${plural(files, 'file')}`;
}

/** Choose tools…'s count: "All 120 tools on", "112 of 120 tools on". */
export function toolsOnText(total: number, disabled: readonly string[]) {
  const on = Math.max(0, total - disabled.length);
  return on === total
    ? `All ${plural(total, 'tool')} on`
    : `${on} of ${plural(total, 'tool')} on`;
}

/** The attachment cache's size limits. */
export const CACHE_LIMITS: SettingsSelectOption<
  Preferences['attachmentsMaxMB']
>[] = [
  { label: '250 MB', value: 250 },
  { label: '500 MB', value: 500 },
  { label: '1 GB', value: 1000 },
  { label: '2 GB', value: 2000 },
];

/** What the attachment cache's Clear menu offers. */
export const CACHE_CLEARS: { label: string; command: PlainCommandId }[] = [
  { label: 'Clear older than 7 days', command: 'attachments.clearOld' },
  { label: 'Clear over 5 MB', command: 'attachments.clearLarge' },
  { label: 'Clear all', command: 'attachments.clearAll' },
];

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
  /** In search results: big editors show as a link to their section. */
  searching: boolean;
  weekStartsOn: number;
  modelTest: ModelTest;
  onTestModel: () => void;
  onConfirm: (confirm: SettingsConfirm) => void;
  onShowSection: (section: string) => void;
  onClose: () => void;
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

/** Clear data's checklist dialog. */
export const CLEAR_DATA_CONFIRM: SettingsConfirm = {
  title: 'Clear data',
  detail: '',
  confirmLabel: 'Clear',
  clearData: true,
};

// ── The modal: its sections, search and page ────────────────────────────

const SECTION_ICONS: Record<SettingsSectionId, IconName> = {
  general: 'sliders',
  appearance: 'contrast',
  notifications: 'bell',
  keyboard: 'keyboard',
  schedule: 'lucide:clock',
  timesheet: 'calendar',
  jira: 'sync',
  repositories: 'repo',
  model: 'sparkle',
  access: 'plug',
  plugins: 'lucide:puzzle',
  data: 'database',
  about: 'info',
  licenses: 'info',
};

/** The sections, each with its hits while searching. */
export function settingsNav(
  results: SettingsSearchResults,
  searching: boolean,
) {
  const hits = new Map(results.map((r) => [r.section.id, r.rows.length]));
  return SETTINGS_NAV.map((group) => ({
    name: group.name,
    items: group.sections.map((id): SettingsNavEntry => {
      const count = hits.get(id) ?? 0;
      return {
        id,
        label: settingsSection(id).title,
        icon: SECTION_ICONS[id],
        hits: searching ? count : undefined,
        dimmed: searching && count === 0,
      };
    }),
  }));
}

/** The nav row lit: none while searching, Licenses under About. */
export function activeSection(section: SettingsSectionId, searching: boolean) {
  if (searching) return undefined;
  return section === 'licenses' ? 'about' : section;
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

/** What a search found: one group per group of each section it hit. */
export function searchPage(
  results: SettingsSearchResults,
  query: string,
): SettingsPageView {
  const total = results.reduce((sum, r) => sum + r.rows.length, 0);
  return {
    title: 'Search',
    description: `${plural(total, 'setting matches', 'settings match')} “${query.trim()}”`,
    // One card per group of each section.
    groups: searchGroups(results).map(({ section, group, rows }) => ({
      key: `${section.id}:${group}`,
      title: section.title,
      crumb: group ? `› ${group}` : undefined,
      rows,
    })),
  };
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
      const key = `${index}:${group.title}`;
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

/** When a search finds nothing. */
export const noSettingsFound = (query: string) => ({
  title: `No settings match “${query.trim()}”.`,
  note: 'Try “sync”, “theme” or “rules”.',
});

/** A setting that is on or off, as a `Segmented` (the MCP server, a plugin). */
export const ON_OFF = [
  { value: 'off', label: 'Off' },
  { value: 'on', label: 'On' },
] as const;
