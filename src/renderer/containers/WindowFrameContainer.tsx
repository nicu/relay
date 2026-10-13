import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import {
  issueOfPage,
  issuePage,
  neighbourOf,
  type IssueTab,
} from '../../shared/tabs';
import type { Rule } from '../../shared/rules/model';
import { epicTone } from '../../shared/workflow';
import { useInbox } from '../data/useInbox';
import { readIssueDetails } from '../data/useIssueDetails';
import { useIssueList } from '../data/useIssueList';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useIssueCursor } from '../hooks/useIssueCursor';
import { useNavigation } from '../hooks/useNavigation';
import { usePersistentState } from '../hooks/usePersistentState';
import { readStore, useStore } from '../hooks/useStore';
import { useResizableWidth } from '../hooks/useResizableWidth';
import { openIssueLinks, useTabs } from '../hooks/useTabs';
import { useWindowControls } from '../hooks/useWindowControls';
import { useTokenPx } from '../hooks/useTokenPx';
import { PageLayout } from '../layouts/PageLayout';
import {
  WindowFrameLayout,
  type SidebarMode,
} from '../layouts/WindowFrameLayout';
import type { EpicNavItem } from '../presenters/EpicNavPresenter';
import { PageHeaderPresenter } from '../presenters/PageHeaderPresenter';
import { PlaceholderPresenter } from '../presenters/PlaceholderPresenter';
import { ResizeHandle } from '../primitives';
import { FlowPageContainer } from './FlowPageContainer';
import { GroupEditorContainer } from './GroupEditorContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { InboxPageContainer } from './InboxPageContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssuePageContainer } from './IssuePageContainer';
import { IssueRailContainer } from './IssueRailContainer';
import { IssuesPageContainer } from './IssuesPageContainer';
import { NotificationsPageContainer } from './NotificationsPageContainer';
import { QuickOpenContainer } from './QuickOpenContainer';
import { RuleEditorContainer } from './RuleEditorContainer';
import { selectRule } from './RulesCursor';
import { RuleFromEventContainer } from './RuleFromEventContainer';
import { ruleFromEvent } from './RulesModel';
import { SearchedPageContainer } from './SearchedPageContainer';
import { SettingsContainer, type SettingsRequest } from './SettingsContainer';
import { SidebarContainer } from './SidebarContainer';
import { TitleBarContainer } from './TitleBarContainer';
import { ToastContainer } from './ToastContainer';
import { WeekPageContainer } from './WeekPageContainer';
import { WeekSummaryContainer } from './WeekSummaryContainer';

// Named gaps: filled by real screens and the Inspector/Assistant later.
const MAIN_PLACEHOLDER = [0.62, 0.78, 0.54, 0.7];
const INSPECTOR_PLACEHOLDER = [0.5, 0.86, 0.72];

const EPIC_PREFIX = 'epic:';

export function WindowFrameContainer() {
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  // Read once: the window opens on the "Open to" page.
  const navigation = useNavigation(prefs.openTo);
  const [settings, setSettings] = useState<SettingsRequest | null>(null);
  const [ruleDraft, setRuleDraft] = useState<Rule | null>(null);
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const tabs = useTabs();
  const controls = useWindowControls();
  const activeIssue = issueOfPage(navigation.activeId);
  const assigned = useIssueList('assigned');
  const searched = useIssueList('searched');
  const inbox = useInbox();
  const [inboxCursor, setInboxCursor] = useInboxCursor();
  const [issueCursor, setIssueCursor] = useIssueCursor();
  const [sidebarMode, setSidebarMode] = usePersistentState<SidebarMode>(
    'jiraAssistant.sidebar',
    'full',
  );
  const [inspectorOpen, setInspectorOpen] = usePersistentState(
    'jiraAssistant.inspector',
    true,
  );

  // The sidebar: dragged from its right edge, full mode only.
  const sidebarWidth = useResizableWidth({
    key: 'jiraAssistant.sidebarWidth',
    fallback: useTokenPx('--sidebar-w'),
    min: useTokenPx('--sidebar-min-w'),
    max: useTokenPx('--sidebar-max-w'),
    edge: 'right',
  });

  // Pages whose right panel shows the open issue.
  const issuesPage =
    navigation.activeId === 'my-work' ||
    navigation.activeId === 'searched' ||
    navigation.activeId.startsWith(EPIC_PREFIX);

  // The right panel: dragged from its left edge, one width per variant.
  const inspectorVariant =
    navigation.activeId === 'needs-me' || issuesPage || activeIssue
      ? 'detail'
      : 'panel';
  const inspectorDefault = useTokenPx('--inspector-w');
  const detailDefault = useTokenPx('--inspector-w-wide');
  // An issue page's Details, Development, Links: narrower than a detail panel.
  const widthKind = activeIssue ? 'issue' : inspectorVariant;
  const inspectorWidth = useResizableWidth({
    key: `jiraAssistant.inspectorWidth.${widthKind}`,
    fallback:
      inspectorVariant === 'detail' && !activeIssue
        ? detailDefault
        : inspectorDefault,
    min: useTokenPx('--inspector-min-w'),
    max: useTokenPx('--inspector-max-w'),
    edge: 'left',
  });

  // This window's handlers for the view/nav commands. Buttons, shortcuts and
  // menu items all run these by id.
  useCommandHandler('view.toggleSidebar', () =>
    setSidebarMode((mode) => (mode === 'full' ? 'rail' : 'full')),
  );
  useCommandHandler('view.toggleInspector', () =>
    setInspectorOpen((open) => !open),
  );
  useCommandHandler('view.showInspector', () => setInspectorOpen(true));
  useCommandHandler('nav.open', ({ page }) => navigation.go(page));
  // An issue's page, in its tab. One the app doesn't hold is looked up in
  // Jira first (it joins Searched for); one Jira doesn't have opens there.
  const showIssue = (key: string, groupId?: string) => {
    void runCommand('tabs.open', { key, groupId });
    navigation.go(issuePage(key));
  };
  useCommandHandler('issue.open', ({ key, groupId }) => {
    const known =
      tabs.view.issues[key] ||
      assigned.data?.some((i) => i.key === key) ||
      searched.data?.some((i) => i.key === key) ||
      inbox.data?.items.some((i) => i.issue?.key === key);
    if (known) return showIssue(key, groupId);
    void readIssueDetails(key).then(async (details) => {
      if (details) return showIssue(key, groupId);
      const found = await runCommand('issues.lookup', { key }).catch(
        () => undefined,
      );
      if (found?.found) showIssue(found.key, groupId);
      else void runCommand('issue.openInBrowser', { key });
    });
  });

  // Tabs: ⌘W, next / previous, pin, a group's editor.
  useCommandHandler('tabs.closeActive', () => {
    if (activeIssue) void runCommand('tabs.close', { keys: [activeIssue] });
    else controls.close();
  });
  const stepTab = (step: 1 | -1) => {
    const keys = tabs.view.tabs.map((tab) => tab.key);
    if (keys.length === 0) return;
    const index = activeIssue ? keys.indexOf(activeIssue) : -1;
    const next =
      index < 0
        ? step === 1
          ? 0
          : keys.length - 1
        : (index + step + keys.length) % keys.length;
    navigation.go(issuePage(keys[next]));
  };
  useCommandHandler('tabs.next', () => stepTab(1));
  useCommandHandler('tabs.previous', () => stepTab(-1));
  // The issue shown: its page, else the one open in a list's panel.
  const shownIssue = () =>
    activeIssue ??
    (issuesPage && issueCursor.view === navigation.activeId
      ? issueCursor.key
      : navigation.activeId === 'needs-me'
        ? inbox.data?.items.find((i) => i.id === inboxCursor.current)?.issue
            ?.key
        : null);
  useCommandHandler('issue.openInTab', () => {
    const key = shownIssue();
    if (key && key !== activeIssue) void runCommand('issue.open', { key });
  });
  useCommandHandler('tabs.togglePin', () => {
    const key = shownIssue();
    if (!key) return;
    const pinned = tabs.view.tabs.some((t) => t.key === key && t.pinned);
    void runCommand('tabs.setPinned', { key, pinned: !pinned });
  });
  // Group commands without an id act on the shown tab's group.
  const groupOf = (id?: string) =>
    id ?? tabs.view.tabs.find((t) => t.key === activeIssue)?.groupId;
  useCommandHandler('tabs.editGroup', (params) => {
    const id = groupOf(params?.id);
    if (id) setEditingGroup(id);
  });
  useCommandHandler('tabs.newInGroup', (params) => {
    const id = groupOf(params?.id);
    if (id) void runCommand('view.quickOpen', { groupId: id });
  });
  useCommandHandler('tabs.openGroupLinks', (params) => {
    const id = groupOf(params?.id);
    if (!id) return;
    void openIssueLinks(
      tabs.view.tabs.filter((t) => t.groupId === id).map((t) => t.key),
    );
  });
  useCommandHandler('issue.openLinks', (params) => {
    const key = params?.key ?? activeIssue;
    if (key) void openIssueLinks([key]);
  });
  // Main knows the page shown: undo returns to it, and tab commands that
  // name no tab (⌘K, MCP) act on the one shown.
  useEffect(() => {
    void runCommand('nav.shown', { page: navigation.activeId });
  }, [navigation.activeId]);
  // Undo / redo, back to where the step was made. A tab closed since is
  // gone: its step just undoes where you are.
  useCommandHandler('nav.revisit', ({ page }) => {
    const key = issueOfPage(page);
    if (key && !readStore('issues.tabs').tabs.some((t) => t.key === key)) {
      return;
    }
    navigation.go(page);
  });

  // A closed tab leaves the history; closing the one shown goes back to the
  // page before it, else (none left) to the tab beside it.
  const previousTabs = useRef<IssueTab[]>(tabs.view.tabs);
  const { remove } = navigation;
  useEffect(() => {
    const before = previousTabs.current;
    previousTabs.current = tabs.view.tabs;
    const left = new Set(tabs.view.tabs.map((tab) => tab.key));
    const closed = before.filter((tab) => !left.has(tab.key));
    if (closed.length === 0) return;
    const closing = new Set(closed.map((tab) => tab.key));
    const next =
      activeIssue && closing.has(activeIssue)
        ? neighbourOf(before, activeIssue, closing)
        : null;
    remove(
      closed.map((tab) => issuePage(tab.key)),
      next ? issuePage(next) : undefined,
    );
  }, [tabs.view.tabs, activeIssue, remove]);

  // Peek: the issue panel on an issue list, else its Needs me item, else
  // My work's or Searched for's panel; else its own page.
  useCommandHandler('issue.peek', ({ key }) => {
    void runCommand('tabs.visit', { key });
    const assignedIssue = assigned.data?.some((i) => i.key === key);
    if (issuesPage && assignedIssue) {
      setIssueCursor({ view: navigation.activeId, key });
      setInspectorOpen(true);
      return;
    }
    const item = inbox.data?.items.find((i) => i.issue?.key === key);
    if (item) {
      navigation.go('needs-me');
      setInboxCursor({ current: item.id });
      setInspectorOpen(true);
      return;
    }
    if (assignedIssue) {
      navigation.go('my-work');
      setIssueCursor({ view: 'my-work', key });
      setInspectorOpen(true);
      return;
    }
    if (searched.data?.some((i) => i.key === key)) {
      navigation.go('searched');
      setIssueCursor({ view: 'searched', key });
      setInspectorOpen(true);
      return;
    }
    void runCommand('issue.open', { key });
  });
  // Opens Flow → Rules on a rule, from anywhere (Needs me's "Edit rule").
  useCommandHandler('rules.edit', ({ id }) => {
    navigation.go('flow');
    selectRule(id);
    setInspectorOpen(true);
  });
  // From any page (⌘K, Flow's ⋯): rule changes otherwise wait for new events.
  const resort = useMutation('rulesResort');
  useCommandHandler('rules.resort', () => void resort.run({}));
  // The Settings modal, over whatever this window shows.
  useCommandHandler('settings.open', (params) =>
    setSettings({ section: params?.section, row: params?.row }),
  );
  useCommandHandler('settings.close', () => setSettings(null));
  // "Hide changes like this", from an event's menu, a row's menu or ⌘K.
  useCommandHandler('rules.fromEvent', (params) => {
    const itemId = params?.itemId ?? inboxCursor.current;
    const item = inbox.data?.items.find((i) => i.id === itemId);
    const event =
      params?.event ??
      (params?.eventId
        ? item?.events.find((e) => e.id === params.eventId)
        : (item?.headline ?? item?.events.at(-1)));
    if (event) setRuleDraft(ruleFromEvent(event));
  });
  useCommandHandler('nav.back', navigation.back);
  useCommandHandler('nav.forward', navigation.forward);

  const open = useMemo(
    () => (assigned.data ?? []).filter((i) => i.status.category !== 'done'),
    [assigned.data],
  );

  // Needs me counts what needs you; My work, everything open on your plate.
  const navItems = navigation.items.map((item) =>
    item.id === 'needs-me'
      ? { ...item, badge: inbox.data?.items.length ?? 0 }
      : item.id === 'my-work'
        ? { ...item, trailing: String(open.length) }
        : item,
  );

  // Epics of the open assigned issues, busiest first.
  const epics = useMemo<EpicNavItem[]>(() => {
    const byKey = new Map<string, EpicNavItem>();
    for (const issue of open) {
      if (!issue.epic) continue;
      const id = EPIC_PREFIX + issue.epic.key;
      const entry = byKey.get(id) ?? {
        id,
        name: issue.epic.summary || issue.epic.key,
        tone: epicTone(issue.epic.key),
        count: 0,
      };
      entry.count++;
      byKey.set(id, entry);
    }
    return [...byKey.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    );
  }, [open]);

  const activeEpic = epics.find((epic) => epic.id === navigation.activeId);
  let main;
  if (navigation.activeId === 'needs-me') {
    main = <InboxPageContainer />;
  } else if (navigation.activeId === 'my-work') {
    main = (
      <IssuesPageContainer key="my-work" viewId="my-work" title="My work" />
    );
  } else if (navigation.activeId === 'searched') {
    main = <SearchedPageContainer />;
  } else if (navigation.activeId === 'week') {
    main = <WeekPageContainer />;
  } else if (navigation.activeId === 'flow') {
    main = <FlowPageContainer />;
  } else if (navigation.activeId === 'notifications') {
    main = <NotificationsPageContainer />;
  } else if (activeIssue) {
    main = <IssuePageContainer issueKey={activeIssue} />;
  } else if (navigation.activeId.startsWith(EPIC_PREFIX)) {
    main = (
      <IssuesPageContainer
        key={navigation.activeId}
        viewId={navigation.activeId}
        title={
          activeEpic?.name ?? navigation.activeId.slice(EPIC_PREFIX.length)
        }
        epicKey={navigation.activeId.slice(EPIC_PREFIX.length)}
      />
    );
  } else {
    main = (
      <PageLayout
        header={<PageHeaderPresenter title={navigation.active?.label ?? ''} />}
        body={<PlaceholderPresenter lines={MAIN_PLACEHOLDER} />}
      />
    );
  }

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
          />
        }
        sidebar={
          <SidebarContainer
            navItems={navItems}
            epics={epics}
            showEpics={prefs.sidebarEpics}
            showCounts={prefs.sidebarCounts}
            activeId={navigation.activeId}
            compact={sidebarMode === 'rail'}
            onNavigate={navigation.go}
          />
        }
        main={main}
        sidebarWidth={sidebarMode === 'full' ? sidebarWidth.width : undefined}
        sidebarResizer={
          <ResizeHandle label="Resize sidebar" {...sidebarWidth.handle} />
        }
        toast={<ToastContainer />}
        // The inbox's bulk bar shows while rows are ticked; stay above it.
        toastRaised={
          navigation.activeId === 'needs-me' && inboxCursor.picked.size > 0
        }
        inspectorVariant={inspectorVariant}
        inspectorWidth={inspectorWidth.width}
        inspectorResizer={
          <ResizeHandle label="Resize side panel" {...inspectorWidth.handle} />
        }
        inspector={
          activeIssue ? (
            <IssueRailContainer issueKey={activeIssue} />
          ) : navigation.activeId === 'needs-me' ? (
            <InboxDetailContainer />
          ) : issuesPage ? (
            <IssueInspectorContainer
              issueKey={
                issueCursor.view === navigation.activeId
                  ? issueCursor.key
                  : null
              }
            />
          ) : navigation.activeId === 'week' ? (
            <WeekSummaryContainer />
          ) : navigation.activeId === 'flow' ? (
            <RuleEditorContainer />
          ) : (
            <PlaceholderPresenter
              lines={INSPECTOR_PLACEHOLDER}
              density="compact"
            />
          )
        }
      />
      {ruleDraft && (
        <RuleFromEventContainer
          initial={ruleDraft}
          onClose={() => setRuleDraft(null)}
        />
      )}
      <QuickOpenContainer />
      {editingGroup && (
        <GroupEditorContainer
          groupId={editingGroup}
          onClose={() => setEditingGroup(null)}
        />
      )}
      {settings && (
        <SettingsContainer
          request={settings}
          onClose={() => setSettings(null)}
        />
      )}
    </>
  );
}
