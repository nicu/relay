import { useCallback, useMemo, useState } from 'react';
import { arrangeProjects } from '../../shared/projects';
import { pageView, peekListView, RELEASE_PAGE } from '../../shared/pages';
import { layoutOf } from '../../shared/view-state';
import { useUpcomingReleases } from '../data/useUpcomingReleases';
import { useIssueList } from '../data/useIssueList';
import { PanelToggle } from '../hooks/usePanelToggle';
import { ChatPageKeys, ChatPanelKey } from '../hooks/useChatPanelKey';
import { keyScope } from '../../shared/assistant-chat';
import { useStore } from '../hooks/useStore';
import { useWindowChatControl } from '../hooks/useWindowChatControl';
import { useWindowCommands } from '../hooks/useWindowCommands';
import { useWindowDialogs } from '../hooks/useWindowDialogs';
import { useWindowPage } from '../hooks/useWindowPage';
import { useContentWidth } from '../hooks/useContentWidth';
import { useWindowPanels } from '../hooks/useWindowPanels';
import { useWindowSelection } from '../hooks/useWindowSelection';
import { SettingsPageContext, useSettingsPage } from '../hooks/useSettingsPage';
import { useSearchShow } from '../hooks/useSearchShow';
import { useInspectorPresence } from '../hooks/useInspectorPresence';
import { usePeekEvents } from '../hooks/usePeek';
import { WindowFrameLayout } from '../layouts/WindowFrameLayout';
import { SplitEmptyContainer } from './SplitEmptyContainer';
import { ResizeHandle } from '../primitives';
import { sidebarPages } from '../view-models/windowPage';
import { projectNavItems } from '../view-models/sidebar';
import { FindInPageContainer } from './FindInPageContainer';
import { SettingsSidebarContainer } from './SettingsSidebarContainer';
import { SidebarContainer } from './SidebarContainer';
import { StatusBarContainer } from './StatusBarContainer';
import { TitleBarContainer } from './TitleBarContainer';
import { ToastContainer } from './ToastContainer';
import { WindowDialogsContainer } from './WindowDialogsContainer';
import { NoticeDialogContainer } from './NoticeDialogContainer';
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
  const settings = useSettingsPage(
    navigation,
    page.settingsSection,
    page.settingsNav,
  );
  // A split page with an empty list closes its right side (null: loading).
  const [split, setSplit] = useState<{ page: string; empty: boolean | null }>({
    page: page.id,
    empty: null,
  });
  const reportSplit = useCallback(
    (empty: boolean | null) => setSplit({ page: page.id, empty }),
    [page.id],
  );
  const splitEmpty = split.page === page.id && split.empty === true;
  // The page's view's layout: the Releases page's calendar has no peek.
  const viewLayout = layoutOf(useStore('views'), page.id);
  // The title bar's lights and buttons over the sidebar: its least width.
  const lead = useContentWidth<HTMLDivElement>();
  const panels = useWindowPanels(page, splitEmpty, viewLayout, lead.width);
  const { sidebarMode, sidebarWidth, inspectorWidth } = panels;
  const { inspectorOpen, inspectorToggles, peeking, railShown } = panels;
  // A peek's toggle is pressed while it peeks: the Timesheet's side shows
  // without one.
  const toggleOpen = inspectorToggles === 'peek' ? peeking : railShown;
  const panelToggle = useMemo(
    () => ({ toggles: inspectorToggles, open: toggleOpen }),
    [inspectorToggles, toggleOpen],
  );

  const assigned = useIssueList('assigned');
  // Triage's and Releases' sidebar rows wait for something to show.
  const triageList = useIssueList('triage', prefs.modules.triage);
  const upcomingReleases = useUpcomingReleases(prefs.modules.releases);
  useWindowCommands({
    navigation,
    page,
    tabs: navigation.tabs,
    assigned: assigned.data,
    inboxItems,
    shownIssue,
    dialogs,
  });
  useSearchShow(navigation.activeId);
  // A signal opened on a page with a peek: its issue, peeked at it.
  usePeekEvents(page.id, peekListView(page, viewLayout));
  const chatShown = useWindowChatControl({ page, inboxItem, assistantOn });
  // What the side panel shows (a release page: its release): the chat's
  // Chats menu lists the chats about it, and a new chat is about it.
  const panelKey =
    scope?.key ?? (page.releaseKey ? RELEASE_PAGE + page.releaseKey : null);
  // The issues the page shows, for the `#` menu's This page group: kept
  // while the selection's items are the same, whatever array they come in.
  const selectedKeys = selection.selectedItems.join(' ');
  const pageKeys = useMemo(
    () => [
      ...new Set(
        [panelKey, ...(selectedKeys ? selectedKeys.split(' ') : [])].filter(
          (key): key is string => !!key && !keyScope(key),
        ),
      ),
    ],
    [panelKey, selectedKeys],
  );

  const open = useMemo(
    () => (assigned.data ?? []).filter((i) => i.status.category !== 'done'),
    [assigned.data],
  );
  const navItems = sidebarPages(navigation.items, {
    assistantOn,
    modules: prefs.modules,
    unread: inboxUnread,
    open,
    triage: triageList.data?.length,
    releases: upcomingReleases.data?.length,
    current: page.id,
  });
  const projectEpics = useIssueList('epics');
  const projectList = useStore('jira.projectList');
  const arrangement = useStore('projects.arrangement');
  const projects = useMemo(
    () =>
      arrangeProjects(
        projectNavItems({
          open,
          epics: projectEpics.data,
          projects: projectList,
        }),
        arrangement,
      ),
    [open, projectEpics.data, projectList, arrangement],
  );

  const inspectorShown = useInspectorPresence(
    inspectorOpen,
    `${navigation.activeTab?.id ?? ''}:${navigation.activeId}`,
    <WindowInspectorContainer
      page={page}
      listIssue={listIssue}
      peeking={panels.peeking}
    />,
  );

  return (
    <SettingsPageContext.Provider value={settings}>
      <ChatPanelKey.Provider value={panelKey}>
        <ChatPageKeys.Provider value={pageKeys}>
          <PanelToggle.Provider value={panelToggle}>
            <SplitEmptyContainer
              key={page.id}
              pageId={page.id}
              onChange={reportSplit}
            />
            <WindowFrameLayout
              sidebarMode={sidebarMode}
              inspectorOpen={inspectorOpen}
              inspectorMotion={inspectorShown}
              titleBar={
                <TitleBarContainer
                  sidebarMode={sidebarMode}
                  navigation={navigation}
                  leadRef={lead.ref}
                />
              }
              sidebar={
                // Settings swaps the app's sidebar for its sections (Linear's).
                page.settingsNav ? (
                  <SettingsSidebarContainer compact={sidebarMode === 'rail'} />
                ) : (
                  <SidebarContainer
                    navItems={navItems}
                    projects={projects.shown}
                    hiddenProjects={projects.hidden}
                    pinned={arrangement.pinned}
                    showEpics={prefs.sidebarEpics}
                    activeId={navigation.activeId}
                    selectedItems={selection.selectedItems}
                    compact={sidebarMode === 'rail'}
                    onNavigate={navigation.go}
                  />
                )
              }
              main={
                <WindowMainContainer
                  page={page}
                  label={navigation.active?.label ?? ''}
                  tabs={navigation.tabs}
                  activeTab={navigation.activeTab}
                />
              }
              sidebarWidth={
                sidebarMode === 'full' ? sidebarWidth.size : undefined
              }
              sidebarResizer={
                <ResizeHandle label="Resize sidebar" {...sidebarWidth.handle} />
              }
              overlay={chatShown && <WindowChatOverlayContainer />}
              // Only while it has something: the Assistant's runs and chats.
              statusBar={
                assistantOn && (
                  <StatusBarContainer
                    assistantOn={assistantOn}
                    chatShown={chatShown}
                  />
                )
              }
              find={<FindInPageContainer />}
              toast={<ToastContainer />}
              // Stay above the bulk bar, and above the Assistant page's ask box.
              toastRaised={selection.inboxPicking || page.id === 'assistant'}
              inspectorTone={PANEL_TONES[prefs.panelTone]}
              inspectorWidth={inspectorWidth.size}
              inspectorResizer={
                <ResizeHandle
                  label="Resize side panel"
                  {...inspectorWidth.handle}
                />
              }
              inspector={inspectorShown.content}
            />
          </PanelToggle.Provider>
          <WindowDialogsContainer dialogs={dialogs} />
          <NoticeDialogContainer />
        </ChatPageKeys.Provider>
      </ChatPanelKey.Provider>
    </SettingsPageContext.Provider>
  );
}
