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
import { useStore } from '../hooks/useStore';
import { WindowCaptionsContainer } from './WindowCaptionsContainer';
import { stripGroups } from '../view-models/tabStrip';

interface TitleBarContainerProps {
  sidebarMode: SidebarMode;
  navigation: Navigation;
}

/**
 * The row at the top (docs/ui-structure.md › Window chrome): the window's
 * controls or ≡ menu, the sidebar toggle, Recently viewed, back and forward,
 * then the tabs and + (while the window has more than one, or View ›
 * Always Show Tabs).
 */
export function TitleBarContainer({
  sidebarMode,
  navigation,
}: TitleBarContainerProps) {
  const { platform, shortcutFor } = usePlatform();
  const controls = useWindowControls();
  const strip = useTabStrip(navigation);
  // One tab: no strip (⌘T makes another), unless View › Always Show Tabs.
  const { alwaysShowTabs } = useStore('app.preferences');
  const stripShown = alwaysShowTabs || strip.tabs.length > 1;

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
        stripShown && (
          <TabStripPresenter
            {...stripGroups(strip.tabs)}
            closeLabel={strip.closeLabel}
            newShortcut={shortcutFor('tabs.new')}
            onSelect={strip.onSelect}
            onClose={strip.onClose}
            onMenu={strip.onMenu}
            onNew={strip.onNew}
            dragFor={strip.dragFor}
            stripRef={strip.stripRef}
          />
        )
      }
      captions={<WindowCaptionsContainer side="trailing" />}
    />
  );
}
