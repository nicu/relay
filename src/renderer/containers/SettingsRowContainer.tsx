import type { ReactNode } from 'react';
import type { CommandId } from '../../shared/commands';
import type {
  PreferenceKey,
  Preferences,
  SettingDetail,
  SettingRow,
  SettingsInfo,
} from '../../shared/settings';
import type { McpStatus } from '../../shared/mcp';
import type { ThemePreference } from '../../shared/window-frame';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { SettingsAccountPresenter } from '../presenters/SettingsAccountPresenter';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsMcpStatusPresenter } from '../presenters/SettingsMcpStatusPresenter';
import { SettingsQuietHoursPresenter } from '../presenters/SettingsQuietHoursPresenter';
import { SettingsSchedulePresenter } from '../presenters/SettingsSchedulePresenter';
import { SettingsSegmentedPresenter } from '../presenters/SettingsSegmentedPresenter';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';
import { SettingsThemesPresenter } from '../presenters/SettingsThemesPresenter';
import { SettingsTimeRangePresenter } from '../presenters/SettingsTimeRangePresenter';
import { SettingsTogglePresenter } from '../presenters/SettingsTogglePresenter';
import { SettingsBlock, SettingsRow } from '../primitives';
import { SettingsMcpClientsContainer } from './SettingsMcpClientsContainer';
import { SettingsNumberContainer } from './SettingsNumberContainer';
import { SettingsTextContainer } from './SettingsTextContainer';

/** A destructive row's question, answered in the modal's confirm dialog. */
export interface SettingsConfirm {
  title: string;
  detail: string;
  confirmLabel: string;
  command: CommandId;
  /** The command's params, when it takes any (`mcp.removeClient { id }`). */
  params?: unknown;
  /** Clear data: its own checklist dialog instead of a yes/no question. */
  clearData?: true;
}

const THEMES: { id: ThemePreference; name: string }[] = [
  { id: 'system', name: 'System' },
  { id: 'graphite', name: 'Graphite' },
  { id: 'paper', name: 'Paper' },
];

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const FIND_BY_NAME = 'Find by name';

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "2 minutes ago", "3 hours ago", "yesterday". */
function ago(at: number, now: number) {
  const seconds = Math.round((at - now) / 1000);
  if (Math.abs(seconds) < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

function megabytes(bytes: number) {
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** The text a row's `detail` names, from the live settings info. */
function detailText(
  detail: SettingDetail | undefined,
  info: SettingsInfo | undefined,
  now: number,
) {
  if (!detail || detail === 'none' || !info) return undefined;
  switch (detail) {
    case 'dbSize':
      return megabytes(info.dbSize);
    case 'attachmentCache': {
      const { bytes, files } = info.attachmentCache;
      return files === 0
        ? 'Empty'
        : `${megabytes(bytes)} · ${files} ${files === 1 ? 'file' : 'files'}`;
    }
    case 'lastSync':
      return info.lastSync === null
        ? 'Not synced yet'
        : `${ago(info.lastSync, now)} · ${info.issueCount} ${info.issueCount === 1 ? 'issue' : 'issues'}`;
    case 'projects':
      return info.projects.length ? info.projects.join(', ') : 'None yet';
    case 'version':
      return info.buildDate
        ? `${info.version} (${info.buildDate})`
        : info.version;
    case 'ruleCount':
      return `${info.ruleCount} rules · ${info.rulesOn} on`;
  }
}

function siteHost(url: string, fallback: string) {
  try {
    return new URL(url).host;
  } catch {
    return fallback;
  }
}

/** The server's line: listening, its error, starting, or off. */
function mcpStatusLine(status: McpStatus, mode: Preferences['mcpMode']) {
  if (mode === 'off') return { tone: 'muted' as const, text: 'Off' };
  if (status.listening) {
    return {
      tone: 'ok' as const,
      text: `Listening on 127.0.0.1:${status.port}`,
    };
  }
  if (status.error) return { tone: 'bad' as const, text: status.error };
  return { tone: 'muted' as const, text: 'Starting…' };
}

const setPref = <K extends PreferenceKey>(key: K, value: Preferences[K]) =>
  runCommand('settings.set', { key, value });

const run = (command: CommandId) => runCommand(command, undefined as never);

/**
 * One settings row: reads its value, draws its control, and changes it
 * through `settings.set` (or the command the row names).
 */
export function SettingsRowContainer({
  row,
  prefs,
  info,
  now,
  match,
  flash,
  searching,
  weekStartsOn,
  onConfirm,
  onShowSection,
  onClose,
}: {
  row: SettingRow;
  prefs: Preferences;
  info: SettingsInfo | undefined;
  now: number;
  match?: [number, number];
  flash: boolean;
  /** In search results: big editors show as a link to their section. */
  searching: boolean;
  weekStartsOn: number;
  onConfirm: (confirm: SettingsConfirm) => void;
  onShowSection: (section: string) => void;
  onClose: () => void;
}) {
  const theme = useStore('app.theme');
  const connection = useStore('jira.connection');
  const mcpStatus = useStore('mcp.status');
  const menu = useMenuButton();
  const control = row.control;
  const soon = row.available === false ? 'Coming soon' : undefined;

  const plain = (children: ReactNode, description = row.description) => (
    <SettingsRow
      rowId={row.id}
      label={row.label}
      match={match}
      description={description}
      soon={soon}
      flash={flash}
    >
      {children}
    </SettingsRow>
  );

  switch (control.type) {
    case 'toggle':
      return plain(
        <SettingsTogglePresenter
          label={row.label}
          checked={prefs[control.pref] === true}
          onChange={(checked) => void setPref(control.pref, checked)}
        />,
      );

    case 'select': {
      const current = control.options.find(
        (option) => option.value === prefs[control.pref],
      );
      return plain(
        <SettingsSelectPresenter
          label={row.label}
          value={current?.label ?? String(prefs[control.pref])}
          open={menu.open}
          buttonRef={menu.buttonRef}
          onOpen={() =>
            void menu.show(
              control.options.map((option) => ({
                label: option.label,
                checked: option === current,
                run: () =>
                  void setPref(
                    control.pref,
                    option.value as Preferences[PreferenceKey],
                  ),
              })),
            )
          }
        />,
      );
    }

    case 'segmented':
      return plain(
        <SettingsSegmentedPresenter
          label={row.label}
          options={control.options.map((option) => ({
            value: String(option.value),
            label: option.label,
          }))}
          value={String(prefs[control.pref])}
          onChange={(value) => {
            const option = control.options.find(
              (o) => String(o.value) === value,
            );
            if (option) {
              void setPref(
                control.pref,
                option.value as Preferences[PreferenceKey],
              );
            }
          }}
        />,
      );

    case 'time-range':
      return plain(
        <SettingsTimeRangePresenter
          label={row.label}
          start={prefs.workingHours.start}
          end={prefs.workingHours.end}
          onChange={(range) => {
            if (range.start && range.end) void setPref('workingHours', range);
          }}
        />,
      );

    case 'quiet-hours':
      return plain(
        <SettingsQuietHoursPresenter
          value={prefs.quietHours}
          onChange={(value) => {
            if (value.start && value.end) void setPref('quietHours', value);
          }}
        />,
      );

    case 'schedule': {
      const digest = prefs.digest;
      const days = Array.from({ length: 7 }, (_, i) => (weekStartsOn + i) % 7);
      return plain(
        <SettingsSchedulePresenter
          label={row.label}
          enabled={digest.enabled}
          days={days.map((day) => ({
            value: day,
            label: SHORT_DAYS[day],
            on: digest.days.includes(day),
          }))}
          at={digest.at}
          onToggle={(enabled) => void setPref('digest', { ...digest, enabled })}
          onDay={(day) =>
            void setPref('digest', {
              ...digest,
              days: digest.days.includes(day)
                ? digest.days.filter((d) => d !== day)
                : [...digest.days, day].sort(),
            })
          }
          onTime={(at) => {
            if (at) void setPref('digest', { ...digest, at });
          }}
        />,
      );
    }

    case 'themes':
      return (
        <SettingsBlock rowId={row.id} flash={flash}>
          <SettingsThemesPresenter
            themes={THEMES.map((t) => ({ ...t, selected: t.id === theme }))}
            onSelect={(id) => void runCommand('app.setTheme', { theme: id })}
          />
        </SettingsBlock>
      );

    case 'account':
      return (
        <SettingsBlock rowId={row.id} flash={flash}>
          <SettingsAccountPresenter
            account={
              connection.status === 'connected'
                ? {
                    name: connection.account.name,
                    avatarUrl: connection.account.avatarUrl,
                    site: siteHost(connection.site.url, connection.site.name),
                  }
                : undefined
            }
            onConnect={() => void run('app.openSetupWindow')}
            onDisconnect={() => void run('jira.disconnect')}
          />
        </SettingsBlock>
      );

    case 'shortcuts':
      // The editor itself fills the Keyboard page; a search hit points there.
      return plain(
        searching && (
          <SettingsActionsPresenter
            actions={[
              {
                label: 'Show',
                onClick: () => onShowSection('keyboard'),
              },
            ]}
          />
        ),
      );

    case 'field-picker': {
      const fields = info?.fields ?? [];
      const chosen = prefs.testField;
      const found = info?.testField
        ? fields.find((field) => field.id === info.testField)
        : undefined;
      const label =
        chosen === null
          ? found
            ? `${FIND_BY_NAME} · ${found.name}`
            : FIND_BY_NAME
          : (fields.find((field) => field.id === chosen)?.name ?? chosen);
      return plain(
        <SettingsSelectPresenter
          label={row.label}
          value={label}
          open={menu.open}
          buttonRef={menu.buttonRef}
          onOpen={() =>
            void menu.show([
              {
                label: FIND_BY_NAME,
                checked: chosen === null,
                run: () => void setPref('testField', null),
              },
              ...(fields.length ? [{ separator: true as const }] : []),
              ...fields.map((field) => ({
                label: field.name,
                checked: field.id === chosen,
                run: () => void setPref('testField', field.id),
              })),
            ])
          }
        />,
      );
    }

    case 'text': {
      const value = prefs[control.pref];
      return plain(
        <SettingsTextContainer
          label={row.label}
          pref={control.pref}
          value={typeof value === 'string' ? value : ''}
          placeholder={
            (control.pref === 'testTemplate' && info?.testTemplate) ||
            control.placeholder
          }
        />,
      );
    }

    case 'number': {
      const value = prefs[control.pref];
      return plain(
        <SettingsNumberContainer
          label={row.label}
          pref={control.pref}
          value={typeof value === 'number' ? value : control.min}
          min={control.min}
          max={control.max}
        />,
      );
    }

    case 'mcp-status': {
      const line = mcpStatusLine(mcpStatus, prefs.mcpMode);
      return plain(
        <SettingsMcpStatusPresenter tone={line.tone} text={line.text} />,
      );
    }

    case 'mcp-clients':
      return (
        <SettingsBlock rowId={row.id} flash={flash}>
          <SettingsMcpClientsContainer now={now} onConfirm={onConfirm} />
        </SettingsBlock>
      );

    case 'button': {
      const detail = detailText(control.detail, info, now);
      const description =
        [row.description, detail].filter(Boolean).join(' · ') || undefined;
      return plain(
        <SettingsActionsPresenter
          actions={[
            { label: control.label, onClick: () => void run(control.command) },
          ]}
        />,
        description,
      );
    }

    case 'buttons': {
      const detail = detailText(control.detail, info, now);
      return plain(
        <SettingsActionsPresenter
          actions={control.buttons.map((button) => ({
            label: button.label,
            onClick: () => void run(button.command),
          }))}
        />,
        [row.description, detail].filter(Boolean).join(' · ') || undefined,
      );
    }

    case 'danger':
      return plain(
        <SettingsActionsPresenter
          actions={[
            {
              label: control.label,
              danger: true,
              onClick: () =>
                onConfirm({
                  title: `${row.label}?`,
                  detail: control.confirm,
                  confirmLabel: control.label.replace(/…$/, ''),
                  command: control.command,
                }),
            },
          ]}
        />,
      );

    case 'clear-data':
      return plain(
        <SettingsActionsPresenter
          actions={[
            {
              label: 'Clear data…',
              danger: true,
              onClick: () =>
                onConfirm({
                  title: 'Clear data',
                  detail: '',
                  confirmLabel: 'Clear',
                  command: 'settings.clearData',
                  clearData: true,
                }),
            },
          ]}
        />,
      );

    case 'link':
      return plain(
        <SettingsActionsPresenter
          actions={[
            {
              label: control.label,
              icon: 'arrow-up-right',
              onClick: () => {
                void runCommand('nav.open', { page: control.page });
                onClose();
              },
            },
          ]}
        />,
      );

    case 'value':
      return plain(
        <SettingsActionsPresenter
          value={detailText(control.detail, info, now)}
        />,
      );
  }
}
