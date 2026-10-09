import { useState, type Ref } from 'react';
import appIcon from '../../../assets/icons/icon-small.svg';
import { useSyncStatus, type SyncSummary } from '../data/useSyncStatus';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useWindowControls } from '../hooks/useWindowControls';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { TitleBarLayout } from '../layouts/TitleBarLayout';
import { AppMenuPresenter } from '../presenters/AppMenuPresenter';
import { CommandSearchPresenter } from '../presenters/CommandSearchPresenter';
import { GnomeCaptionsPresenter } from '../presenters/GnomeCaptionsPresenter';
import { HistoryNavPresenter } from '../presenters/HistoryNavPresenter';
import { PanelTogglePresenter } from '../presenters/PanelTogglePresenter';
import { SyncStatusPresenter } from '../presenters/SyncStatusPresenter';
import { TrafficLightsPresenter } from '../presenters/TrafficLightsPresenter';
import { WindowsCaptionsPresenter } from '../presenters/WindowsCaptionsPresenter';
import type { DotTone } from '../primitives';

const SYNC_LABELS: Record<
  SyncSummary['state'],
  { tone: DotTone; label: string }
> = {
  idle: { tone: 'ok', label: 'Synced' },
  syncing: { tone: 'info', label: 'Syncing…' },
  offline: { tone: 'muted', label: 'Offline' },
  error: { tone: 'bad', label: 'Sync failed' },
};

interface TitleBarContainerProps {
  sidebarMode: SidebarMode;
  inspectorOpen: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  searchRef: Ref<HTMLInputElement>;
}

export function TitleBarContainer({
  sidebarMode,
  inspectorOpen,
  canGoBack,
  canGoForward,
  searchRef,
}: TitleBarContainerProps) {
  const { platform, captions, shortcutFor } = usePlatform();
  const controls = useWindowControls();
  const sync = SYNC_LABELS[useSyncStatus().state];
  const [query, setQuery] = useState('');

  const ownsControls = captions !== 'frame';
  const windowActions = {
    maximized: controls.maximized,
    onMinimize: controls.minimize,
    onToggleMaximize: controls.toggleMaximize,
    onClose: controls.close,
  };

  // macOS: traffic lights sit over the sidebar column (hidden in fullscreen).
  // Windows / GNOME: app mark + ≡ menu on the left, window buttons on the right.
  let lead = null;
  let trailingCaptions = null;
  if (platform === 'macos') {
    if (ownsControls && !controls.fullscreen) {
      lead = <TrafficLightsPresenter ghost={captions === 'overlay'} />;
    }
  } else {
    lead = (
      <AppMenuPresenter
        icon={appIcon}
        menuLabel={platform === 'windows' ? 'Menu' : 'Main menu'}
        onOpenMenu={controls.showMenu}
      />
    );
    if (ownsControls && platform === 'windows') {
      trailingCaptions = (
        <WindowsCaptionsPresenter
          ghost={captions === 'overlay'}
          {...windowActions}
        />
      );
    }
    if (ownsControls && platform === 'linux') {
      trailingCaptions = <GnomeCaptionsPresenter {...windowActions} />;
    }
  }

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
          inputRef={searchRef}
          query={query}
          shortcut={shortcutFor('view.focusSearch') ?? ''}
          onQueryChange={setQuery}
        />
      }
      status={
        <>
          <SyncStatusPresenter tone={sync.tone} label={sync.label} />
          <PanelTogglePresenter
            side="right"
            label="Toggle right panel"
            open={inspectorOpen}
            onToggle={() => runCommand('view.toggleInspector', undefined)}
          />
        </>
      }
      captions={trailingCaptions}
    />
  );
}
