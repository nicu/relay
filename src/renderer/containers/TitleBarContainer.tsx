import type { Ref } from 'react';
import { runCommand } from '../hooks/useCommands';
import type { Navigation } from '../hooks/useNavigation';
import { usePlatform } from '../hooks/usePlatform';
import { useTabStrip } from '../hooks/useTabStrip';
import { useWindowControls } from '../hooks/useWindowControls';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { TitleBarLayout } from '../layouts/TitleBarLayout';
import { AppMenuPresenter } from '../presenters/AppMenuPresenter';
import { HistoryNavPresenter } from '../presenters/HistoryNavPresenter';
import { PanelTogglePresenter } from '../presenters/PanelTogglePresenter';
import { TabStripPresenter } from '../presenters/TabStripPresenter';
import { WindowCaptionsContainer } from './WindowCaptionsContainer';
import { stripGroups } from '../view-models/tabStrip';

interface TitleBarContainerProps {
  sidebarMode: SidebarMode;
  navigation: Navigation;
  /** Measures the lead column's content: the sidebar's least width. */
  leadRef?: Ref<HTMLDivElement>;
}

/**
 * The row at the top (docs/ui-structure.md › Window chrome): over the
 * sidebar the window's controls or ≡ menu, the sidebar toggle, Recently
 * viewed, back and forward; over the page the tabs (always one) and +.
 */
export function TitleBarContainer({
  sidebarMode,
  navigation,
  leadRef,
}: TitleBarContainerProps) {
  const { platform, shortcutFor } = usePlatform();
  const controls = useWindowControls();
  const strip = useTabStrip(navigation);

  // macOS: traffic lights (none in full screen). Windows / Linux: the ≡
  // menu where macOS has the lights; their buttons at the row's end, or
  // GNOME's at its start when its layout says so.
  const lead =
    platform === 'macos' ? (
      <WindowCaptionsContainer side="lead" />
    ) : (
      <AppMenuPresenter
        menuLabel={platform === 'windows' ? 'Menu' : 'Main menu'}
        onOpenMenu={controls.showMenu}
      />
    );

  return (
    <TitleBarLayout
      platform={platform}
      sidebarMode={sidebarMode}
      leadRef={leadRef}
      lead={lead}
      leadCaptions={
        platform === 'linux' && <WindowCaptionsContainer side="lead" />
      }
      leadAction={
        <PanelTogglePresenter
          side="left"
          label={sidebarMode === 'full' ? 'Hide sidebar' : 'Show sidebar'}
          open={sidebarMode === 'full'}
          size="bar"
          shortcut={shortcutFor('view.toggleSidebar')}
          onToggle={() => runCommand('view.toggleSidebar', undefined)}
        />
      }
      history={
        <HistoryNavPresenter
          canGoBack={navigation.canGoBack}
          canGoForward={navigation.canGoForward}
          onBack={() => runCommand('nav.back', undefined)}
          onForward={() => runCommand('nav.forward', undefined)}
          recent={{
            open: strip.recentOpen,
            buttonRef: strip.clockRef,
            onOpen: strip.onRecent,
          }}
          shortcuts={{
            back: shortcutFor('nav.back'),
            forward: shortcutFor('nav.forward'),
            recent: shortcutFor('nav.recent'),
          }}
        />
      }
      tabs={
        <TabStripPresenter
          {...stripGroups(strip.tabs)}
          closeLabel={strip.closeLabel}
          closeShortcut={strip.closeShortcut}
          newShortcut={shortcutFor('tabs.new')}
          onSelect={strip.onSelect}
          onClose={strip.onClose}
          onMenu={strip.onMenu}
          onNew={strip.onNew}
          dragFor={strip.dragFor}
          stripRef={strip.stripRef}
        />
      }
      captions={<WindowCaptionsContainer side="trailing" />}
    />
  );
}
