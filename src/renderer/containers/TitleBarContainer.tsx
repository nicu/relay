import appIcon from '../../../assets/icons/icon-small.svg';
import type { OutboxStatus } from '../../shared/data/outbox';
import { plural } from '../../shared/format';
import { useSyncStatus, type SyncSummary } from '../data/useSyncStatus';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useWindowControls } from '../hooks/useWindowControls';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { TitleBarLayout } from '../layouts/TitleBarLayout';
import { AppMenuPresenter } from '../presenters/AppMenuPresenter';
import { CommandSearchPresenter } from '../presenters/CommandSearchPresenter';
import { HistoryNavPresenter } from '../presenters/HistoryNavPresenter';
import { PanelTogglePresenter } from '../presenters/PanelTogglePresenter';
import { SyncStatusPresenter } from '../presenters/SyncStatusPresenter';
import type { DotTone } from '../primitives';
import { fetchProgress } from '../view/fetchEverything';
import { WindowCaptionsContainer } from './WindowCaptionsContainer';

const SYNC_LABELS: Record<
  SyncSummary['state'],
  { tone: DotTone; label: string }
> = {
  idle: { tone: 'ok', label: 'Synced' },
  syncing: { tone: 'info', label: 'Syncing…' },
  offline: { tone: 'muted', label: 'Offline' },
  error: { tone: 'bad', label: 'Sync failed' },
};

/** Changes made in the app that Jira hasn't taken: waiting, or refused. */
const OUTBOX_LABELS = {
  pending: { tone: 'info', label: 'Not in Jira yet' },
  failed: { tone: 'bad', label: 'Not in Jira' },
} as const satisfies Record<string, { tone: DotTone; label: string }>;

const SYNC_LABEL_TEXTS = [
  ...Object.values(SYNC_LABELS),
  ...Object.values(OUTBOX_LABELS),
].map(({ label }) => label);

/** The list behind the title bar's status: each change and what to do with it. */
function outboxMenu({ entries, paused }: OutboxStatus): MenuEntry[] {
  return [
    ...(paused ? [{ header: 'Waiting for you to sign in to Jira' }] : []),
    ...entries.flatMap((entry): MenuEntry[] => [
      {
        header: entry.error
          ? `${entry.label}: ${entry.error}`
          : entry.state === 'pushing'
            ? `${entry.label}: sending…`
            : entry.label,
      },
      {
        label: 'Retry Now',
        enabled: entry.state !== 'pushing',
        run: () => void runCommand('outbox.retry', { id: entry.id }),
      },
      {
        label: 'Discard',
        enabled: entry.state !== 'pushing',
        run: () => void runCommand('outbox.discard', { id: entry.id }),
      },
      {
        label: `Open ${entry.issueKey}`,
        run: () => void runCommand('issue.open', { key: entry.issueKey }),
      },
      { separator: true },
    ]),
    {
      label: 'Send All to Jira Now',
      run: () => void runCommand('outbox.retryAll', undefined),
    },
  ];
}

interface TitleBarContainerProps {
  sidebarMode: SidebarMode;
  inspectorOpen: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

export function TitleBarContainer({
  sidebarMode,
  inspectorOpen,
  canGoBack,
  canGoForward,
}: TitleBarContainerProps) {
  const { platform, shortcutFor } = usePlatform();
  const controls = useWindowControls();
  const syncState = useSyncStatus().state;
  // Fetch Everything reads as syncing, and can stop from here.
  const fetchAll = useStore('issues.fetchEverything');
  const outbox = useStore('outbox');
  const failed = outbox.entries.filter((e) => e.state === 'failed').length;
  const waiting = outbox.entries.length;
  const sync =
    fetchAll.running || (syncState === 'syncing' && !failed)
      ? SYNC_LABELS.syncing
      : failed
        ? OUTBOX_LABELS.failed
        : waiting
          ? OUTBOX_LABELS.pending
          : SYNC_LABELS[syncState];
  const outboxDetail = waiting
    ? [
        `${plural(waiting, 'change')} not in Jira yet`,
        failed ? `${failed} refused` : '',
        outbox.paused ? 'waiting for sign-in' : '',
        syncState === 'offline' ? 'offline' : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;
  const openMenu = useContextMenu();
  useCommandHandler(
    'outbox.showChanges',
    () => void openMenu(outboxMenu(outbox)),
    waiting > 0,
  );

  // macOS: traffic lights sit over the sidebar column (hidden in fullscreen).
  // Windows / GNOME: app mark + ≡ menu on the left, window buttons on the right.
  const lead =
    platform === 'macos' ? (
      <WindowCaptionsContainer side="lead" />
    ) : (
      <AppMenuPresenter
        icon={appIcon}
        menuLabel={platform === 'windows' ? 'Menu' : 'Main menu'}
        onOpenMenu={controls.showMenu}
      />
    );

  return (
    <TitleBarLayout
      platform={platform}
      sidebarMode={sidebarMode}
      lead={lead}
      leadAction={
        <PanelTogglePresenter
          side="left"
          label={sidebarMode === 'rail' ? 'Show sidebar' : 'Hide sidebar'}
          open={sidebarMode === 'full'}
          onToggle={() => runCommand('view.toggleSidebar', undefined)}
        />
      }
      history={
        <HistoryNavPresenter
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onBack={() => runCommand('nav.back', undefined)}
          onForward={() => runCommand('nav.forward', undefined)}
        />
      }
      search={
        <CommandSearchPresenter
          shortcut={shortcutFor('view.focusSearch') ?? ''}
          onOpen={() => void runCommand('view.focusSearch', undefined)}
        />
      }
      status={
        <>
          <SyncStatusPresenter
            tone={sync.tone}
            label={sync.label}
            labels={SYNC_LABEL_TEXTS}
            detail={
              fetchAll.running
                ? `Fetching everything · ${fetchProgress(fetchAll).toLowerCase()}`
                : outboxDetail
            }
            onOpen={
              waiting
                ? () => void runCommand('outbox.showChanges', undefined)
                : undefined
            }
            cancel={
              fetchAll.running
                ? {
                    label: 'Stop fetching everything',
                    onCancel: () =>
                      void runCommand(
                        'issues.cancelFetchEverything',
                        undefined,
                      ),
                  }
                : undefined
            }
          />
          <PanelTogglePresenter
            side="right"
            label="Toggle right panel"
            open={inspectorOpen}
            onToggle={() => runCommand('view.toggleInspector', undefined)}
          />
        </>
      }
      captions={<WindowCaptionsContainer side="trailing" />}
    />
  );
}
