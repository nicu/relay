import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMoveOldFilters } from '../hooks/useIssueFilters';
import type { Issue, IssueRef } from '../../shared/data/models';
import { useAttachToIssue } from '../data/useAttachFiles';
import { pickFiles } from '../hooks/pickFiles';
import { assistantSetUp } from '../../shared/assistant';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import { issueOfPage, issuePage } from '../../shared/tabs';
import { epicView, issueTypeKind } from '../../shared/workflow';
import { useInbox } from '../data/useInbox';
import { useIssueList } from '../data/useIssueList';
import { useMutation } from '../data/useMutation';
import { useCommandHandler } from '../hooks/useCommands';
import { isDraftId } from '../../shared/timesheet';
import { useTimesheetCommands } from '../hooks/useTimesheetCommands';
import { useInboxWideCommands } from '../hooks/useInboxCommands';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useIssueOpenCommands } from '../hooks/useIssueOpenCommands';
import { useViewRefresh } from '../hooks/useViewRefresh';
import { useIssueWriteCommands } from '../hooks/useIssueWriteCommands';
import {
  clearChosenChat,
  showSide,
  type AssistantScope,
} from '../hooks/useAssistantSide';
import {
  requestConversationTab,
  useConversationTab,
} from '../hooks/useConversationCursor';
import {
  epicCursorView,
  readIssueCursor,
  setIssueCursor,
  useIssueCursor,
  WEEK_CURSOR_VIEW,
} from '../hooks/useIssueCursor';
import { isNewIssueKey } from '../../shared/new-issue';
import { useNavigation } from '../hooks/useNavigation';
import { usePersistentState } from '../hooks/usePersistentState';
import { readStore, useStore } from '../hooks/useStore';
import { useRememberSelection } from '../hooks/useRememberSelection';
import { useResizableSize } from '../hooks/useResizableSize';
import { useRecipeCommands } from '../hooks/useRecipeCommands';
import { useRuleCommands } from '../hooks/useRuleCommands';
import { useTabCommands } from '../hooks/useTabCommands';
import { useTabs } from '../hooks/useTabs';
import { useWindowControls } from '../hooks/useWindowControls';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import {
  WindowFrameLayout,
  type SidebarMode,
} from '../layouts/WindowFrameLayout';
import type { EpicNavItem } from '../presenters/EpicNavPresenter';
import type { ProjectNavItem } from '../presenters/SidebarRowPresenter';
import { issueKeyProject } from '../../shared/issue-key';
import { PlaceholderPresenter } from '../presenters/PlaceholderPresenter';
import { ResizeHandle } from '../primitives';
import { useAgentCommands } from '../hooks/useAgentCommands';
import { useAssistantCommands } from '../hooks/useAssistantCommands';
import { AssistantPageContainer } from './AssistantPageContainer';
import { AssistantPanelContainer } from './AssistantPanelContainer';
import { RulesPageContainer } from './RulesPageContainer';
import { GroupEditorContainer } from './GroupEditorContainer';
import { LogTimeContainer, type LogTimeRequest } from './LogTimeContainer';
import { MoveIssueContainer, type MoveRequest } from './MoveIssueContainer';
import { NewIssueContainer, type NewIssueRequest } from './NewIssueContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { InboxPageContainer } from './InboxPageContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssuePageContainer } from './IssuePageContainer';
import { IssueRailContainer } from './IssueRailContainer';
import { IssuesPageContainer } from './IssuesPageContainer';
import { QuickOpenContainer } from './QuickOpenContainer';
import { RecipeEditorContainer } from './RecipeEditorContainer';
import { RecipesPageContainer } from './RecipesPageContainer';
import { RuleEditorContainer } from './RuleEditorContainer';
import { RecheckInboxContainer } from './RecheckInboxContainer';
import {
  RuleFromEventContainer,
  type RuleDraftRequest,
} from './RuleFromEventContainer';
import { ruleFromEvent } from '../../shared/rules/factory';
import { SettingsContainer, type SettingsRequest } from './SettingsContainer';
import { SidebarContainer } from './SidebarContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { EpicPanelContainer } from './EpicPanelContainer';
import { TitleBarContainer } from './TitleBarContainer';
import { ToastContainer } from './ToastContainer';
import { WeekPageContainer } from './WeekPageContainer';
import { ActivityPageContainer } from './ActivityPageContainer';
import { ActivityPanelContainer } from './ActivityPanelContainer';
import { WeekPanelContainer } from './WeekPanelContainer';

// Named gaps: filled by real screens and the Inspector/Assistant later.
const MAIN_PLACEHOLDER = [0.62, 0.78, 0.54, 0.7];

const MY_WORK_EMPTY = {
  title: 'Nothing assigned to you',
  detail: 'Issues assigned to you in Jira show up here.',
};
const TRIAGE_EMPTY = {
  title: 'Nothing to pick up',
  detail:
    'Open issues in the projects you follow that nobody has and no epic holds show up here.',
};

/** Triage keeps an issue until someone has it or an epic holds it. */
const untaken = (issue: Issue) =>
  !issue.assigneeId && !issue.epic && !issue.parent;

/** A project's page (`project:PAY`, docs/plans/projects.md). */
const PROJECT_PREFIX = 'project:';
const INSPECTOR_PLACEHOLDER = [0.5, 0.86, 0.72];

const EPIC_PREFIX = 'epic:';

export function WindowFrameContainer() {
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  // Read once: the window opens on the "Open to" page, or where it was,
  // with back and forward as they were.
  // The Notifications page is gone: a window left there opens Inbox. Flow
  // is now Rules.
  const currentPage = (page: string) =>
    page.replace(/^notifications$/, 'needs-me').replace(/^flow$/, 'rules');
  const place = prefs.openTo === 'last' ? readStore('app.place') : null;
  const navigation = useNavigation(
    prefs.openTo === 'last'
      ? currentPage(place?.page ?? 'needs-me')
      : prefs.openTo,
    place?.history && {
      stack: place.history.stack.map(currentPage),
      index: place.history.index,
    },
  );
  useRememberSelection(prefs.openTo === 'last');
  const [settings, setSettings] = useState<SettingsRequest | null>(null);
  const [ruleDraft, setRuleDraft] = useState<RuleDraftRequest | null>(null);
  const [recheck, setRecheck] = useState(false);
  const [logTime, setLogTime] = useState<LogTimeRequest | null>(null);
  const [move, setMove] = useState<MoveRequest | null>(null);
  const [newIssue, setNewIssue] = useState<NewIssueRequest | null>(null);
  // An issue created in the app got its Jira key: its page and selection
  // follow (its tab moves in main); a draft discarded: they go.
  const renamed = useStore('issues.renamed');
  const followed = useStore('projects.followed');
  // Those before this window opened aren't its to apply.
  const renamedSeen = useRef(renamed.seq);
  useEffect(() => {
    for (const { seq, from, to } of renamed.recent) {
      if (seq <= renamedSeen.current) continue;
      // Gone (a draft discarded): its page leaves the history.
      if (to === null) navigation.remove([issuePage(from)]);
      else navigation.rename(issuePage(from), issuePage(to));
      const cursor = readIssueCursor();
      if (cursor.key === from) setIssueCursor({ ...cursor, key: to });
    }
    renamedSeen.current = renamed.seq;
  }, [renamed]);
  const deleteWorklog = useMutation('worklogDelete');
  const discardDrafts = useMutation('worklogDraftsDiscard');
  useCommandHandler('worklog.edit', ({ worklog }) => setLogTime({ worklog }));
  useCommandHandler('timesheet.editDraft', ({ draft }) =>
    setLogTime({ draft }),
  );
  // ⌫ on the Timesheet: worklogs are deleted, drafts dropped.
  useCommandHandler('worklog.delete', ({ ids }) => {
    const drafts = ids.filter(isDraftId);
    if (drafts.length > 0) void discardDrafts.run({ ids: drafts });
    for (const id of ids) if (!isDraftId(id)) void deleteWorklog.run({ id });
  });
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const tabs = useTabs();
  const controls = useWindowControls();
  const activeIssue = issueOfPage(navigation.activeId);
  // A sidebar Epics row shows that epic's page in place (no tab): the same
  // page and rail as the epic's own tab. Tab commands still follow tabs.
  const epicKey = navigation.activeId.startsWith(EPIC_PREFIX)
    ? navigation.activeId.slice(EPIC_PREFIX.length)
    : null;
  const pageIssue = activeIssue ?? epicKey;
  // New issue: in the page's project (an issue's key names it) and, on an
  // epic's page, in that epic.
  useCommandHandler('issue.create', (params) => {
    const shown =
      pageIssue ??
      (issueCursor.view === navigation.activeId ? issueCursor.key : null);
    const project =
      shown && !isNewIssueKey(shown) ? shown.split('-')[0] : undefined;
    setNewIssue({
      projectKey: params?.projectKey ?? project,
      epicKey: params?.epicKey ?? epicKey ?? undefined,
    });
  });
  const assigned = useIssueList('assigned');
  const inbox = useInbox();
  const [inboxCursor] = useInboxCursor();
  // The issue the window shows: its page, the list's or Week's panel, or
  // Inbox's open item.
  const shownIssue = () =>
    pageIssue ??
    (issueCursor.view === navigation.activeId ||
    (navigation.activeId === 'week' && issueCursor.view === WEEK_CURSOR_VIEW)
      ? issueCursor.key
      : null) ??
    (navigation.activeId === 'needs-me'
      ? inbox.data?.items.find((item) => item.id === inboxCursor.current)?.issue
          ?.key
      : undefined);
  // Log time on the issue asked for, else the one the window shows.
  useCommandHandler('worklog.log', (params) => {
    const key = params?.key ?? shownIssue();
    if (key) setLogTime({ key });
  });
  // A move whose screen wants something: its dialog.
  useCommandHandler('issue.moveWithFields', (params) => setMove(params));
  // Attach files from disk to the issue asked for, else the one shown.
  const attachToIssue = useAttachToIssue();
  useCommandHandler('issue.attachFile', (params) => {
    const key = params?.key ?? shownIssue();
    if (!key) return;
    void pickFiles().then((files) => {
      if (files.length > 0) void attachToIssue(key, files);
    });
  });
  const [issueCursor] = useIssueCursor();
  const [sidebarMode, setSidebarMode] = usePersistentState<SidebarMode>(
    'relay.sidebar',
    'full',
  );
  const [inspectorOpen, setInspectorOpen] = usePersistentState(
    'relay.inspector',
    true,
  );

  // The sidebar: dragged from its right edge, full mode only.
  const sidebarWidth = useResizableSize({
    key: 'relay.sidebarWidth',
    fallback: useTokenPx('--sidebar-w'),
    min: useTokenPx('--sidebar-min-w'),
    max: useTokenPx('--sidebar-max-w'),
    edge: 'right',
  });

  // Pages whose right panel shows the open issue.
  const projectKey = navigation.activeId.startsWith(PROJECT_PREFIX)
    ? navigation.activeId.slice(PROJECT_PREFIX.length)
    : null;
  // A project's page: Triage's issues of that project.
  const projectUntaken = useCallback(
    (issue: Issue) => issue.projectKey === projectKey && untaken(issue),
    [projectKey],
  );
  const issuesPage =
    navigation.activeId === 'my-work' ||
    navigation.activeId === 'triage' ||
    projectKey !== null;

  // The right panel: dragged from its left edge, one width per variant.
  // Every page with a panel of its own (an item, the Timesheet's issue, the Rules
  // page's rule editor) shows it edge to edge, as My work's; only placeholders sit
  // in the inset frame.
  const inspectorVariant =
    navigation.activeId === 'needs-me' ||
    issuesPage ||
    pageIssue ||
    navigation.activeId === 'week' ||
    navigation.activeId === 'activity' ||
    navigation.activeId === 'rules' ||
    navigation.activeId === 'assistant' ||
    navigation.activeId === 'recipes'
      ? 'detail'
      : 'panel';
  const inspectorDefault = useTokenPx('--inspector-w');
  const detailDefault = useTokenPx('--inspector-w-wide');
  // An issue page's Details, Development, Links: narrower than a detail
  // panel. An epic page's panel shows its selected issue as My work's does,
  // so it shares the detail panel's width.
  const epicPage =
    epicKey !== null ||
    (activeIssue !== null &&
      issueTypeKind(tabs.view.issues[activeIssue]?.type) === 'epic');
  // The Assistant page's context column has its own width.
  const contextDefault = useTokenPx('--assistant-context-w');
  const widthKind =
    pageIssue && !epicPage
      ? 'issue'
      : navigation.activeId === 'assistant'
        ? 'assistant'
        : inspectorVariant;
  const inspectorWidth = useResizableSize({
    key: `relay.inspectorWidth.${widthKind}`,
    fallback:
      widthKind === 'assistant'
        ? contextDefault
        : inspectorVariant === 'detail' && widthKind !== 'issue'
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
  useCommandHandler('nav.inbox', () => navigation.go('needs-me'));
  useCommandHandler('nav.myWork', () => navigation.go('my-work'));
  useCommandHandler('nav.triage', () => navigation.go('triage'));
  useCommandHandler('nav.timesheet', () => navigation.go('week'));
  useCommandHandler('nav.activity', () => navigation.go('activity'));
  useCommandHandler('nav.rules', () => navigation.go('rules'));
  useCommandHandler('nav.assistant', () => navigation.go('assistant'));
  useCommandHandler('nav.recipes', () => navigation.go('recipes'));
  useAssistantCommands(
    () => navigation.go('assistant'),
    navigation.activeId === 'assistant',
  );
  useAgentCommands();
  const showInspector = () => setInspectorOpen(true);
  useIssueWriteCommands();
  useMoveOldFilters();
  useViewRefresh();
  useInboxWideCommands();
  useTimesheetCommands(() => navigation.go('week'));
  useIssueOpenCommands({
    navigation,
    tabs: tabs.view,
    activeIssue,
    pageIssue,
    pageEpic: epicPage ? pageIssue : null,
    issuesPage,
    assigned: assigned.data,
    inboxItems: inbox.data?.items,
    showInspector,
  });
  useTabCommands({
    navigation,
    tabs: tabs.view,
    activeIssue,
    onEditGroup: setEditingGroup,
  });
  useRuleCommands({
    navigation,
    inboxItems: inbox.data?.items,
    showInspector,
    onRecheck: () => setRecheck(true),
    onFromEvent: (event) => setRuleDraft({ rule: ruleFromEvent(event) }),
    shownIssue,
    onDraft: setRuleDraft,
  });
  useRecipeCommands({ navigation, showInspector });
  // The Settings modal, over whatever this window shows.
  useCommandHandler('settings.open', (params) =>
    setSettings({ section: params?.section, row: params?.row }),
  );
  const closeSettings = () => setSettings(null);
  useCommandHandler('settings.close', closeSettings);
  useCommandHandler('nav.back', navigation.back);
  useCommandHandler('nav.forward', navigation.forward);

  const open = useMemo(
    () => (assigned.data ?? []).filter((i) => i.status.category !== 'done'),
    [assigned.data],
  );

  // No model set up: no Assistant anywhere (its pages, its side panel).
  const assistantOn = assistantSetUp(useStore('app.preferences').assistant);
  // Its pages close when the model goes (or a restored place names one).
  const assistantPage =
    navigation.activeId === 'assistant' || navigation.activeId === 'recipes';
  useEffect(() => {
    if (!assistantOn && assistantPage) navigation.go('needs-me');
  }, [assistantOn, assistantPage, navigation]);

  // Inbox counts what's new for you (its unread); My work, everything open
  // on your plate.
  const inboxUnread = (inbox.data?.items ?? []).filter(
    (item) => item.unread,
  ).length;
  // Recipes and the Assistant only once a model is set up.
  const navItems = navigation.items
    .filter(
      (item) =>
        assistantOn || (item.id !== 'assistant' && item.id !== 'recipes'),
    )
    .map((item) =>
      item.id === 'needs-me'
        ? { ...item, badge: inboxUnread }
        : item.id === 'my-work'
          ? { ...item, trailing: String(open.length) }
          : item,
    );

  // The sidebar's Epics, by project: every open epic of the followed
  // projects and the epics of your open issues, busiest first; followed
  // projects first, each listed even without epics (its menu unfollows it).
  const projectEpics = useIssueList('epics');
  const projectList = useStore('jira.projectList');
  const projects = useMemo<ProjectNavItem[]>(() => {
    const epics = new Map<string, EpicNavItem & { project: string }>();
    const add = (epic: IssueRef, mine: number) => {
      const id = EPIC_PREFIX + epic.key;
      const entry = epics.get(id) ?? {
        id,
        ...epicView(epic),
        count: 0,
        project: issueKeyProject(epic.key),
      };
      entry.count += mine;
      epics.set(id, entry);
    };
    for (const epic of projectEpics.data ?? []) add(epic, 0);
    for (const issue of open) if (issue.epic) add(issue.epic, 1);
    const names = new Map(projectList?.map((p) => [p.key, p.name]));
    const keys = [
      ...followed,
      ...[...epics.values()]
        .map((epic) => epic.project)
        .filter((key) => !followed.includes(key))
        .sort(),
    ];
    return [...new Set(keys)].map((key) => ({
      key,
      name: names.get(key) ?? key,
      followed: followed.includes(key),
      epics: [...epics.values()]
        .filter((epic) => epic.project === key)
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .map(({ project: _project, ...epic }) => epic),
    }));
  }, [open, projectEpics.data, projectList, followed]);

  // What the side panel's Assistant is about: the page's selection.
  const listIssue =
    issueCursor.view === navigation.activeId ? issueCursor.key : null;
  const inboxItem =
    navigation.activeId === 'needs-me'
      ? inbox.data?.items.find((item) => item.id === inboxCursor.current)
      : undefined;
  const assistantScope: AssistantScope | null = pageIssue
    ? epicPage
      ? issueCursor.view === epicCursorView(pageIssue) && issueCursor.key
        ? { kind: 'issue', key: issueCursor.key }
        : { kind: 'epic', key: pageIssue }
      : { kind: 'issue', key: pageIssue }
    : inboxItem?.issue
      ? { kind: 'inboxItem', key: inboxItem.issue.key, itemId: inboxItem.id }
      : issuesPage && listIssue
        ? { kind: 'issue', key: listIssue }
        : null;
  // An Inbox item with an Assistant draft to review shows the side panel's
  // Assistant, once as the cursor lands on it (not each time the Issue side
  // mounts again).
  const reviewKey = inboxItem?.ask?.review ? inboxItem.issue?.key : undefined;
  useEffect(() => {
    if (reviewKey) requestConversationTab(reviewKey);
  }, [inboxItem?.id, reviewKey]);
  // ⌘J with the side panel hidden: it opens on the
  // Assistant. While it shows, `SidePanelSwitchContainer` handles it.
  const switchedPanel =
    !!pageIssue ||
    navigation.activeId === 'needs-me' ||
    issuesPage ||
    navigation.activeId === 'rules';
  // `issue.openConversation` with the side panel hidden: the panel it opens
  // shows this scope, so it takes the request instead of opening the issue.
  useConversationTab(
    !inspectorOpen && switchedPanel && assistantOn
      ? (assistantScope?.key ?? '')
      : '',
    () => {
      clearChosenChat(assistantScope?.key);
      showSide('assistant');
    },
  );
  useCommandHandler(
    'assistant.toggleSidebar',
    () => {
      showSide('assistant');
      setInspectorOpen(true);
    },
    !inspectorOpen && switchedPanel && assistantOn,
  );

  let main;
  if (navigation.activeId === 'needs-me') {
    main = <InboxPageContainer />;
  } else if (navigation.activeId === 'my-work') {
    main = (
      <IssuesPageContainer
        key="my-work"
        viewId="my-work"
        title="My work"
        list="assigned"
        withDrafts
        storageKey="relay.issues"
        loading="Loading your issues"
        empty={MY_WORK_EMPTY}
      />
    );
  } else if (navigation.activeId === 'triage') {
    main = (
      <IssuesPageContainer
        key="triage"
        viewId="triage"
        title="Triage"
        list="triage"
        keep={untaken}
        byProject
        storageKey="relay.triage"
        loading="Loading issues to pick up"
        empty={
          followed.length > 0
            ? TRIAGE_EMPTY
            : {
                title: 'No projects followed',
                detail:
                  'Choose the projects whose new work you want to see with ⌘K › Run Setup….',
              }
        }
      />
    );
  } else if (projectKey) {
    main = (
      <IssuesPageContainer
        key={navigation.activeId}
        viewId={navigation.activeId}
        title={
          projectList?.find((p) => p.key === projectKey)?.name ?? projectKey
        }
        list="triage"
        keep={projectUntaken}
        storageKey="relay.project"
        loading="Loading issues to pick up"
        empty={
          followed.includes(projectKey)
            ? TRIAGE_EMPTY
            : {
                title: 'Not followed',
                detail:
                  'Follow this project (its sidebar row’s menu) to see its issues nobody has.',
              }
        }
      />
    );
  } else if (navigation.activeId === 'week') {
    main = <WeekPageContainer />;
  } else if (navigation.activeId === 'activity') {
    main = <ActivityPageContainer />;
  } else if (navigation.activeId === 'rules') {
    main = <RulesPageContainer />;
  } else if (navigation.activeId === 'assistant') {
    main = <AssistantPageContainer />;
  } else if (navigation.activeId === 'recipes') {
    main = <RecipesPageContainer />;
  } else if (pageIssue) {
    main = <IssuePageContainer issueKey={pageIssue} />;
  } else {
    main = (
      <IssuesViewLayout
        header={
          <IssuesViewHeaderPresenter title={navigation.active?.label ?? ''} />
        }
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
            projects={projects}
            showEpics={prefs.sidebarEpics}
            showCounts={prefs.sidebarCounts}
            activeId={navigation.activeId}
            compact={sidebarMode === 'rail'}
            onNavigate={navigation.go}
          />
        }
        main={main}
        sidebarWidth={sidebarMode === 'full' ? sidebarWidth.size : undefined}
        sidebarResizer={
          <ResizeHandle label="Resize sidebar" {...sidebarWidth.handle} />
        }
        toast={<ToastContainer />}
        // The inbox's bulk bar shows while rows are ticked; stay above it.
        toastRaised={
          navigation.activeId === 'needs-me' && inboxCursor.picked.size > 0
        }
        inspectorVariant={inspectorVariant}
        inspectorWidth={inspectorWidth.size}
        inspectorResizer={
          <ResizeHandle label="Resize side panel" {...inspectorWidth.handle} />
        }
        inspector={
          pageIssue && epicPage ? (
            <EpicPanelContainer epicKey={pageIssue} scope={assistantScope} />
          ) : pageIssue ? (
            <SidePanelSwitchContainer
              scope={assistantScope}
              // Another issue's page: its Details, not the Assistant.
              reset={pageIssue}
              details={(sideSwitch) => (
                <IssueRailContainer
                  issueKey={pageIssue}
                  sideSwitch={sideSwitch}
                />
              )}
            />
          ) : navigation.activeId === 'needs-me' ? (
            <SidePanelSwitchContainer
              firstLabel="Issue"
              scope={assistantScope}
              // Another item: its issue, not the Assistant (an item with a
              // draft to review opens the Assistant again, above).
              reset={inboxItem?.id ?? null}
              details={(sideSwitch) => (
                <InboxDetailContainer sideSwitch={sideSwitch} />
              )}
            />
          ) : issuesPage ? (
            <SidePanelSwitchContainer
              firstLabel="Issue"
              scope={assistantScope}
              // Another issue selected: it, not the Assistant.
              reset={listIssue}
              details={(sideSwitch) => (
                <IssueInspectorContainer
                  issueKey={listIssue}
                  sideSwitch={sideSwitch}
                />
              )}
            />
          ) : navigation.activeId === 'week' ? (
            <WeekPanelContainer />
          ) : navigation.activeId === 'activity' ? (
            <ActivityPanelContainer />
          ) : navigation.activeId === 'rules' ? (
            <RuleEditorContainer />
          ) : navigation.activeId === 'assistant' ? (
            <AssistantPanelContainer />
          ) : navigation.activeId === 'recipes' ? (
            <RecipeEditorContainer />
          ) : (
            <PlaceholderPresenter
              lines={INSPECTOR_PLACEHOLDER}
              density="compact"
            />
          )
        }
      />
      {newIssue && (
        <NewIssueContainer
          request={newIssue}
          onClose={() => setNewIssue(null)}
        />
      )}
      {logTime && (
        <LogTimeContainer request={logTime} onClose={() => setLogTime(null)} />
      )}
      {move && (
        <MoveIssueContainer
          key={`${move.key}:${move.statusId}`}
          request={move}
          onClose={() => setMove(null)}
        />
      )}
      {recheck && <RecheckInboxContainer onClose={() => setRecheck(false)} />}
      {ruleDraft && (
        <RuleFromEventContainer
          key={ruleDraft.rule.id}
          request={ruleDraft}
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
        <SettingsContainer request={settings} onClose={closeSettings} />
      )}
    </>
  );
}
