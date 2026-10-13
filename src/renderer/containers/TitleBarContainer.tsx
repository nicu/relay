import appIcon from '../../../assets/icons/icon-small.svg';
import { useSyncStatus, type SyncSummary } from '../data/useSyncStatus';
import { runCommand } from '../hooks/useCommands';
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

const SYNC_LABEL_TEXTS = Object.values(SYNC_LABELS).map(({ label }) => label);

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
  const sync = SYNC_LABELS[fetchAll.running ? 'syncing' : syncState];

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
