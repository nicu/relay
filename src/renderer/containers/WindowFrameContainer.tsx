import { useMemo } from 'react';
import { useCaptures } from '../data/useCaptures';
import { pageView } from '../../shared/pages';
import { useIssueList } from '../data/useIssueList';
import { PanelToggle } from '../hooks/usePanelToggle';
import { ChatPageKeys, ChatPanelKey } from '../hooks/useChatPanelKey';
import { keyScope } from '../../shared/assistant-chat';
import { useStore } from '../hooks/useStore';
import { useWindowChatControl } from '../hooks/useWindowChatControl';
import { useWindowCommands } from '../hooks/useWindowCommands';
import { useWindowDialogs } from '../hooks/useWindowDialogs';
import { useWindowPage } from '../hooks/useWindowPage';
import { useWindowPanels } from '../hooks/useWindowPanels';
import { useWindowSelection } from '../hooks/useWindowSelection';
import { useSearchShow } from '../hooks/useSearchShow';
import { WindowFrameLayout } from '../layouts/WindowFrameLayout';
import { ResizeHandle } from '../primitives';
import { sidebarPages } from '../view-models/windowPage';
import { projectNavItems } from '../view-models/sidebar';
import { FindInPageContainer } from './FindInPageContainer';
import { SidebarContainer } from './SidebarContainer';
import { StatusBarContainer } from './StatusBarContainer';
import { TitleBarContainer } from './TitleBarContainer';
import { ToastContainer } from './ToastContainer';
import { WindowDialogsContainer } from './WindowDialogsContainer';
import { WindowInspectorContainer } from './WindowInspectorContainer';
import { WindowChatOverlayContainer } from './WindowChatOverlayContainer';
import { WindowMainContainer } from './WindowMainContainer';

/** The right panel's surface for each choice of `panelTone`. */
const PANEL_TONES = {
  darker: 'panel-darker',
  same: 'area',
  lighter: 'panel-lighter',
} as const;

/** The window: its page, side regions, dialogs and window-wide commands. */
export function WindowFrameContainer() {
  const { navigation, prefs, assistantOn } = useWindowPage();
  const typeOf = (key: string) => navigation.tabs.issues[key]?.type;
  const page = pageView(navigation.activeId, typeOf);
  const selection = useWindowSelection(page);
  const { shownIssue, scope, inboxItem, inboxItems, listIssue } = selection;
  const { inboxUnread } = selection;
  const dialogs = useWindowDialogs({ page, listIssue, shownIssue });
  const panels = useWindowPanels(page);
  const { sidebarMode, sidebarWidth, inspectorWidth } = panels;
  const { inspectorOpen, inspectorToggles, showInspector } = panels;
  const panelToggle = useMemo(
    () => ({ toggles: inspectorToggles, open: inspectorOpen }),
    [inspectorToggles, inspectorOpen],
  );

  const assigned = useIssueList('assigned');
  useWindowCommands({
    navigation,
    page,
    tabs: navigation.tabs,
    assigned: assigned.data,
    inboxItems,
    showInspector,
    shownIssue,
    dialogs,
  });
  useSearchShow(navigation.activeId);
  const chatShown = useWindowChatControl({ page, inboxItem, assistantOn });
  // What the side panel shows: the chat's Chats menu lists the chats about it.
  const panelKey = scope?.key ?? null;
  // The issues the page shows, for the `#` menu's This page group.
  const pageKeys = useMemo(
    () => [
      ...new Set(
        [panelKey, ...selection.selectedItems].filter(
          (key): key is string => !!key && !keyScope(key),
        ),
      ),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panelKey, ...selection.selectedItems],
  );

  const open = useMemo(
    () => (assigned.data ?? []).filter((i) => i.status.category !== 'done'),
    [assigned.data],
  );
  const captures = useCaptures();
  const navItems = sidebarPages(navigation.items, {
    assistantOn,
    unread: inboxUnread,
    open,
    captures: captures.data?.length ?? 0,
  });
  const projectEpics = useIssueList('epics');
  const projectList = useStore('jira.projectList');
  const followed = useStore('projects.followed');
  const projects = useMemo(
    () =>
      projectNavItems({
        open,
        epics: projectEpics.data,
        projects: projectList,
        followed,
      }),
    [open, projectEpics.data, projectList, followed],
  );

  return (
    <ChatPanelKey.Provider value={panelKey}>
      <ChatPageKeys.Provider value={pageKeys}>
        <PanelToggle.Provider value={panelToggle}>
          <WindowFrameLayout
            sidebarMode={sidebarMode}
            inspectorOpen={inspectorOpen}
            titleBar={
              <TitleBarContainer
                sidebarMode={sidebarMode}
                navigation={navigation}
              />
            }
            sidebar={
              <SidebarContainer
                navItems={navItems}
                projects={projects}
                showEpics={prefs.sidebarEpics}
                activeId={navigation.activeId}
                selectedItems={selection.selectedItems}
                compact={sidebarMode === 'rail'}
                onNavigate={navigation.go}
              />
            }
            main={
              <WindowMainContainer
                page={page}
                label={navigation.active?.label ?? ''}
                tabs={navigation.tabs}
                activeTab={navigation.activeTab}
                recentTabs={navigation.recentTabs}
                keptAlive={prefs.tabsKeptAlive}
                typeOf={typeOf}
              />
            }
            sidebarWidth={
              sidebarMode === 'full' ? sidebarWidth.size : undefined
            }
            sidebarResizer={
              <ResizeHandle label="Resize sidebar" {...sidebarWidth.handle} />
            }
            overlay={chatShown && <WindowChatOverlayContainer />}
            statusBar={
              <StatusBarContainer
                assistantOn={assistantOn}
                chatShown={chatShown}
              />
            }
            find={<FindInPageContainer />}
            toast={<ToastContainer />}
            // Stay above the bulk bar, and above the Assistant page's ask box.
            toastRaised={selection.inboxPicking || page.id === 'assistant'}
            inspectorVariant={panels.inspectorVariant}
            inspectorTone={PANEL_TONES[prefs.panelTone]}
            inspectorWidth={inspectorWidth.size}
            inspectorResizer={
              <ResizeHandle
                label="Resize side panel"
                {...inspectorWidth.handle}
              />
            }
            inspector={
              <WindowInspectorContainer
                page={page}
                inboxItemId={inboxItem?.id ?? null}
                listIssue={listIssue}
              />
            }
          />
        </PanelToggle.Provider>
        <WindowDialogsContainer dialogs={dialogs} />
      </ChatPageKeys.Provider>
    </ChatPanelKey.Provider>
  );
}
