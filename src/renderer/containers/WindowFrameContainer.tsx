import { useMemo } from 'react';
import { pageView } from '../../shared/pages';
import { useIssueList } from '../data/useIssueList';
import { useAssistantChat } from '../hooks/useAssistantChat';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { useTabs } from '../hooks/useTabs';
import { useWindowChatPlace } from '../hooks/useWindowChatPlace';
import { useWindowCommands } from '../hooks/useWindowCommands';
import { useWindowDialogs } from '../hooks/useWindowDialogs';
import { useWindowPage } from '../hooks/useWindowPage';
import { useDockHeight } from '../hooks/useDockHeight';
import { useWindowPanels } from '../hooks/useWindowPanels';
import { useWindowSelection } from '../hooks/useWindowSelection';
import { WindowFrameLayout } from '../layouts/WindowFrameLayout';
import { ResizeHandle } from '../primitives';
import { sidebarPages } from '../view-models/windowPage';
import { projectNavItems } from '../view-models/sidebar';
import { SidebarContainer } from './SidebarContainer';
import { TitleBarContainer } from './TitleBarContainer';
import { AssistantDockContainer } from './AssistantDockContainer';
import { ChatPillContainer } from './ChatPillContainer';
import { ChatTabSwitchPresenter } from '../presenters/ChatTabSwitchPresenter';
import { ToastContainer } from './ToastContainer';
import { WindowDialogsContainer } from './WindowDialogsContainer';
import { WindowInspectorContainer } from './WindowInspectorContainer';
import { WindowChatOverlayContainer } from './WindowChatOverlayContainer';
import { WindowMainContainer } from './WindowMainContainer';

/** The window: its page, side regions, dialogs and window-wide commands. */
export function WindowFrameContainer() {
  const { navigation, prefs, assistantOn } = useWindowPage();
  const tabs = useTabs();
  const page = pageView(
    navigation.activeId,
    (key) => tabs.view.issues[key]?.type,
  );
  const selection = useWindowSelection(page);
  const { shownIssue, scope, inboxItem, inboxItems, listIssue } = selection;
  const { inboxUnread } = selection;
  const dialogs = useWindowDialogs({ page, listIssue, shownIssue });
  const panels = useWindowPanels(page);
  const { sidebarMode, sidebarWidth, inspectorWidth } = panels;
  const { inspectorOpen, showInspector } = panels;

  const assigned = useIssueList('assigned');
  useWindowCommands({
    navigation,
    page,
    tabs: tabs.view,
    assigned: assigned.data,
    inboxItems,
    showInspector,
    shownIssue,
    dialogs,
  });
  const chat = useWindowChatPlace({
    page,
    inboxItem,
    assistantOn,
    inspectorOpen,
    showInspector,
  });
  const dockHeight = useDockHeight();
  // The chat as the side panel's tab: its `Details | Assistant` row shows
  // whichever tab is shown.
  const chatPlace = useAssistantChat().place;
  const chatTabs =
    assistantOn && chatPlace === 'tab' && page.id !== 'assistant';
  // What the side panel shows: the chat's Chats menu lists the chats about it.
  const panelKey = scope?.key ?? null;

  const open = useMemo(
    () => (assigned.data ?? []).filter((i) => i.status.category !== 'done'),
    [assigned.data],
  );
  const navItems = sidebarPages(navigation.items, {
    assistantOn,
    unread: inboxUnread,
    open,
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
    <>
      <WindowFrameLayout
        sidebarMode={sidebarMode}
        inspectorOpen={inspectorOpen}
        titleBar={
          <TitleBarContainer
            sidebarMode={sidebarMode}
            inspectorOpen={inspectorOpen}
            canGoBack={navigation.canGoBack}
            canGoForward={navigation.canGoForward}
            chatPill={chat === 'pill' && <ChatPillContainer />}
          />
        }
        sidebar={
          <SidebarContainer
            navItems={navItems}
            projects={projects}
            showEpics={prefs.sidebarEpics}
            showCounts={prefs.sidebarCounts}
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
          />
        }
        sidebarWidth={sidebarMode === 'full' ? sidebarWidth.size : undefined}
        sidebarResizer={
          <ResizeHandle label="Resize sidebar" {...sidebarWidth.handle} />
        }
        overlay={
          chat === 'float' && <WindowChatOverlayContainer panelKey={panelKey} />
        }
        toast={<ToastContainer />}
        // Stay above the bulk bar, and above the Assistant page's ask box.
        toastRaised={selection.inboxPicking || page.id === 'assistant'}
        inspectorVariant={panels.inspectorVariant}
        inspectorWidth={inspectorWidth.size}
        inspectorResizer={
          <ResizeHandle label="Resize side panel" {...inspectorWidth.handle} />
        }
        inspector={
          <WindowInspectorContainer
            page={page}
            inboxItemId={inboxItem?.id ?? null}
            listIssue={listIssue}
          />
        }
        inspectorChat={
          (chat === 'dock' || chat === 'tab') && (
            <AssistantDockContainer panelKey={panelKey} place={chat} />
          )
        }
        inspectorTabs={
          chatTabs && (
            <ChatTabSwitchPresenter
              shown={chat === 'tab' ? 'assistant' : 'details'}
              onShow={(pane) =>
                void runCommand(
                  pane === 'assistant'
                    ? 'assistant.toggleSidebar'
                    : 'assistant.close',
                  undefined,
                )
              }
            />
          )
        }
        inspectorChatTab={chat === 'tab'}
        inspectorChatRef={dockHeight.ref}
        inspectorChatHeight={dockHeight.size ?? undefined}
        inspectorChatResizer={
          <ResizeHandle
            testId="assistant-chat-resize"
            label="Resize chat"
            visible
            {...dockHeight.handle}
          />
        }
      />
      <WindowDialogsContainer dialogs={dialogs} />
    </>
  );
}
