import type { ReactNode } from 'react';
import type { CommandId, CommandResult } from '../../shared/commands';
import {
  isLocalEndpoint,
  type AssistantSettings,
} from '../../shared/assistant';
import type {
  AssistantPart,
  PreferenceKey,
  Preferences,
  SettingDetail,
  SettingRow,
  SettingsInfo,
} from '../../shared/settings';
import { SHORT_DAY_NAMES, type CalendarFeed } from '../../shared/calendar';
import { formatAgo, plural } from '../../shared/format';
import { siteHost } from '../../shared/jira-connection';
import type { McpStatus } from '../../shared/mcp';
import type { ThemePreference } from '../../shared/window-frame';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { isDarkTheme, useResolvedTheme } from '../hooks/useTheme';
import { SettingsAccountPresenter } from '../presenters/SettingsAccountPresenter';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsDaysPresenter } from '../presenters/SettingsDaysPresenter';
import { SettingsQuietHoursPresenter } from '../presenters/SettingsQuietHoursPresenter';
import { SettingsSchedulePresenter } from '../presenters/SettingsSchedulePresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { SettingsThemesPresenter } from '../presenters/SettingsThemesPresenter';
import { SettingsTimeRangePresenter } from '../presenters/SettingsTimeRangePresenter';
import {
  SeedPicker,
  Segmented,
  SettingsBlock,
  SettingsRow,
  Switch,
} from '../primitives';
import { SettingsDaysOffContainer } from './SettingsDaysOffContainer';
import { SettingsMcpClientsContainer } from './SettingsMcpClientsContainer';
import { SettingsNumberContainer } from './SettingsNumberContainer';
import { SettingsQuickActionsContainer } from './SettingsQuickActionsContainer';
import { SettingsAnswerTimesContainer } from './SettingsAnswerTimesContainer';
import { SettingsReposContainer } from './SettingsReposContainer';
import { SettingsSecretContainer } from './SettingsSecretContainer';
import { SettingsSelectContainer } from './SettingsSelectContainer';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsTextContainer } from './SettingsTextContainer';

const THEMES: { id: ThemePreference; name: string }[] = [
  { id: 'system', name: 'System' },
  { id: 'graphite', name: 'Graphite' },
  { id: 'paper', name: 'Paper' },
  { id: 'clay', name: 'Clay' },
  { id: 'clay-dark', name: 'Clay Dark' },
  { id: 'dynamic', name: 'Dynamic' },
  { id: 'dynamic-dark', name: 'Dynamic Dark' },
];

const FIND_BY_NAME = 'Find by name';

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
        : `${megabytes(bytes)} · ${plural(files, 'file')}`;
    }
    case 'lastSync':
      return info.lastSync === null
        ? 'Not synced yet'
        : `${formatAgo(info.lastSync, now)} · ${plural(info.issueCount, 'issue')}`;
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

/** The calendar feed's line: reading, what it found, or why it failed. */
function feedStatusLine(feed: CalendarFeed, now: number) {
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

/** Test connection, as the Model page shows it (kept by the modal). */
export interface ModelTest {
  testing: boolean;
  result?: CommandResult<'assistant.testConnection'>;
  /** Why the test itself couldn't run (no result, so whether a key is stored is unknown). */
  error?: string;
}

const PROVIDERS: { value: AssistantSettings['provider']; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'openai-compatible', label: 'OpenAI-compatible' },
];

/** Test connection's line: a dot and a word, the detail below the label. */
function modelTestLine(test: ModelTest) {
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

const setPref = <K extends PreferenceKey>(key: K, value: Preferences[K]) =>
  runCommand('settings.set', { key, value });

/** Preferences only the Dynamic themes read: changing one shows Dynamic. */
const DYNAMIC_PREFS: ReadonlySet<PreferenceKey> = new Set([
  'seed',
  'surfaces',
  'clay',
]);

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
  modelTest,
  onTestModel,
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
  modelTest: ModelTest;
  onTestModel: () => void;
  onConfirm: (confirm: SettingsConfirm) => void;
  onShowSection: (section: string) => void;
  onClose: () => void;
}) {
  const theme = useStore('app.theme');
  const { theme: resolvedTheme } = useResolvedTheme();
  const connection = useStore('jira.connection');
  const mcpStatus = useStore('mcp.status');
  const feed = useStore('calendar.feed');
  const control = row.control;
  const soon = row.available === false ? 'Coming soon' : undefined;

  // A Dynamic theme's preference changed: show it, in the Dynamic theme as
  // light or dark as the one shown.
  const showDynamic = (key: PreferenceKey) => {
    if (DYNAMIC_PREFS.has(key) && !resolvedTheme.startsWith('dynamic')) {
      void runCommand('app.setTheme', {
        theme: isDarkTheme(resolvedTheme) ? 'dynamic-dark' : 'dynamic',
      });
    }
  };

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
        <Switch
          label={row.label}
          checked={prefs[control.pref] === true}
          onChange={(checked) => {
            void setPref(control.pref, checked);
            showDynamic(control.pref);
          }}
        />,
      );

    case 'select':
      return plain(
        <SettingsSelectContainer
          label={row.label}
          options={control.options}
          value={prefs[control.pref]}
          onSelect={(value) =>
            void setPref(control.pref, value as Preferences[PreferenceKey])
          }
        />,
      );

    case 'seed':
      return plain(
        <SeedPicker
          label={row.label}
          value={prefs.seed}
          onChange={(value) => {
            void setPref('seed', value);
            showDynamic('seed');
          }}
        />,
      );

    case 'segmented':
      return plain(
        <Segmented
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
              showDynamic(control.pref);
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

    case 'weekdays': {
      const worked = prefs.workingDays;
      return plain(
        <SettingsDaysPresenter
          label={row.label}
          days={Array.from({ length: 7 }, (_, i) => (weekStartsOn + i) % 7).map(
            (day) => ({
              value: day,
              label: SHORT_DAY_NAMES[day],
              on: worked.includes(day),
            }),
          )}
          onDay={(day) => {
            // The last working day stays: nobody works no days.
            if (worked.length === 1 && worked[0] === day) return;
            void setPref(
              'workingDays',
              worked.includes(day)
                ? worked.filter((d) => d !== day)
                : [...worked, day].sort(),
            );
          }}
        />,
      );
    }

    case 'days-off':
      return (
        <SettingsBlock rowId={row.id} flash={flash}>
          <SettingsDaysOffContainer daysOff={prefs.daysOff} now={now} />
        </SettingsBlock>
      );

    case 'calendar-feed': {
      if (control.part === 'url') {
        return plain(
          <SettingsSecretContainer
            label={row.label}
            stored={feed.connected}
            save={(url) => void runCommand('calendar.setFeedUrl', { url })}
          />,
        );
      }
      const line = feedStatusLine(feed, now);
      return plain(
        <>
          <SettingsStatusPresenter tone={line.tone} text={line.text} />
          {feed.connected && (
            <SettingsActionsPresenter
              actions={[
                {
                  label: 'Refresh',
                  onClick: () =>
                    void runCommand('calendar.refreshFeed', undefined),
                },
              ]}
            />
          )}
        </>,
      );
    }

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
            label: SHORT_DAY_NAMES[day],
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

    case 'search-operators':
      // The reference fills the Search page; a search hit points there.
      return plain(
        searching && (
          <SettingsActionsPresenter
            actions={[
              { label: 'Show', onClick: () => onShowSection('search') },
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
        <SettingsSelectContainer
          label={row.label}
          options={[
            { value: null, label: FIND_BY_NAME },
            ...(fields.length ? [{ separator: true as const }] : []),
            ...fields.map((field) => ({ value: field.id, label: field.name })),
          ]}
          value={chosen}
          shown={label}
          onSelect={(value) => void setPref('testField', value)}
        />,
      );
    }

    case 'text': {
      const value = prefs[control.pref];
      return plain(
        <SettingsTextContainer
          label={row.label}
          value={typeof value === 'string' ? value : ''}
          onSave={(next) =>
            void runCommand('settings.set', { key: control.pref, value: next })
          }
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
        <SettingsStatusPresenter tone={line.tone} text={line.text} />,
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

    case 'assistant':
      return assistantRow(control.part);

    case 'repos':
      return (
        <SettingsBlock rowId={row.id} flash={flash}>
          <SettingsReposContainer
            repositories={prefs.repositories}
            onConfirm={onConfirm}
          />
        </SettingsBlock>
      );
  }

  function assistantRow(part: AssistantPart) {
    const assistant = prefs.assistant;
    const setAssistant = (change: Partial<AssistantSettings>) =>
      void setPref('assistant', { ...assistant, ...change });
    const result = modelTest.result;

    switch (part) {
      case 'provider':
        return plain(
          <Segmented
            label={row.label}
            options={PROVIDERS}
            value={assistant.provider}
            onChange={(value) =>
              setAssistant({
                provider: value as AssistantSettings['provider'],
              })
            }
          />,
        );

      case 'baseUrl':
        return plain(
          <SettingsTextContainer
            label={row.label}
            value={assistant.baseUrl}
            placeholder="http://host:port/v1"
            onSave={(baseUrl) => setAssistant({ baseUrl })}
          />,
        );

      case 'model': {
        const models = result?.models ?? [];
        if (models.length === 0) {
          return plain(
            <SettingsTextContainer
              label={row.label}
              value={assistant.model}
              placeholder="Model name"
              onSave={(model) => setAssistant({ model })}
            />,
            'The name the endpoint knows it by. Test the connection to pick from a list.',
          );
        }
        const listed = models.includes(assistant.model) || !assistant.model;
        return plain(
          <SettingsSelectContainer
            label={row.label}
            options={[...(listed ? [] : [assistant.model]), ...models].map(
              (model) => ({ value: model, label: model }),
            )}
            value={assistant.model}
            shown={assistant.model || 'Choose a model'}
            onSelect={(model) => setAssistant({ model })}
          />,
          listed ? undefined : 'Not listed by the endpoint.',
        );
      }

      case 'apiKey':
        return plain(
          <SettingsSecretContainer
            label={row.label}
            stored={result?.hasKey}
            save={(key) =>
              void runCommand('assistant.setApiKey', { key }).then(onTestModel)
            }
          />,
          'Kept in the keychain and never shown again. Local servers need none.',
        );

      case 'status': {
        const line = modelTestLine(modelTest);
        return plain(
          <>
            <SettingsStatusPresenter tone={line.tone} text={line.text} />
            <SettingsActionsPresenter
              actions={[{ label: 'Test', onClick: onTestModel }]}
            />
          </>,
          line.detail,
        );
      }

      case 'timings':
        return (
          <SettingsBlock rowId={row.id} flash={flash}>
            <SettingsAnswerTimesContainer model={assistant.model} />
          </SettingsBlock>
        );

      case 'quickActions':
        return (
          <SettingsQuickActionsContainer
            rowId={row.id}
            prefs={prefs}
            onClose={onClose}
          />
        );

      case 'privacy':
        return plain(
          undefined,
          assistant.provider === 'off'
            ? 'Nothing: the assistant is off.'
            : isLocalEndpoint(assistant.baseUrl)
              ? 'Nothing: the endpoint is on this computer, so issues and code stay here.'
              : 'The issue and excerpts of its repositories go to the endpoint above when you run the assistant.',
        );
    }
  }
}
