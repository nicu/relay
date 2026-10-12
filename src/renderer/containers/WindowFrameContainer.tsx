import { useMemo, useState } from 'react';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import type { Rule } from '../../shared/rules/model';
import { epicTone } from '../../shared/workflow';
import { useInbox } from '../data/useInbox';
import { useIssueList } from '../data/useIssueList';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useIssueCursor } from '../hooks/useIssueCursor';
import { useNavigation } from '../hooks/useNavigation';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useResizableWidth } from '../hooks/useResizableWidth';
import { useTokenPx } from '../hooks/useTokenPx';
import { PageLayout } from '../layouts/PageLayout';
import { SidebarLayout } from '../layouts/SidebarLayout';
import {
  WindowFrameLayout,
  type SidebarMode,
} from '../layouts/WindowFrameLayout';
import {
  EpicNavPresenter,
  type EpicNavItem,
} from '../presenters/EpicNavPresenter';
import { NavListPresenter } from '../presenters/NavListPresenter';
import { PageHeaderPresenter } from '../presenters/PageHeaderPresenter';
import { PlaceholderPresenter } from '../presenters/PlaceholderPresenter';
import { ResizeHandle } from '../primitives';
import { FlowPageContainer } from './FlowPageContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { InboxPageContainer } from './InboxPageContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssuesPageContainer } from './IssuesPageContainer';
import { NotificationsPageContainer } from './NotificationsPageContainer';
import { RuleEditorContainer } from './RuleEditorContainer';
import { selectRule } from './RulesCursor';
import { RuleFromEventContainer } from './RuleFromEventContainer';
import { ruleFromEvent } from './RulesModel';
import { SearchedPageContainer } from './SearchedPageContainer';
import { SettingsContainer, type SettingsRequest } from './SettingsContainer';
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
  const { shortcutFor } = usePlatform();
  // Read once: the window opens on the "Open to" page.
  const navigation = useNavigation(prefs.openTo);
  const [settings, setSettings] = useState<SettingsRequest | null>(null);
  const [ruleDraft, setRuleDraft] = useState<Rule | null>(null);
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
    navigation.activeId === 'needs-me' || issuesPage ? 'detail' : 'panel';
  const inspectorDefault = useTokenPx('--inspector-w');
  const detailDefault = useTokenPx('--inspector-w-wide');
  const inspectorWidth = useResizableWidth({
    key: `jiraAssistant.inspectorWidth.${inspectorVariant}`,
    fallback: inspectorVariant === 'detail' ? detailDefault : inspectorDefault,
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
  // In the app means the issue panel on an issue page, else its Needs me
  // item, else My work's panel. Issues the app doesn't hold open in Jira.
  useCommandHandler('issue.open', ({ key }) => {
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
    void runCommand('issue.openInBrowser', { key });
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
          <SidebarLayout
            primary={
              <NavListPresenter
                items={navItems}
                activeId={navigation.activeId}
                compact={sidebarMode === 'rail'}
                showCounts={prefs.sidebarCounts}
                onSelect={navigation.go}
              />
            }
            sections={
              prefs.sidebarEpics && (
                <EpicNavPresenter
                  heading="Epics"
                  items={epics}
                  activeId={navigation.activeId}
                  compact={sidebarMode === 'rail'}
                  showCounts={prefs.sidebarCounts}
                  onSelect={navigation.go}
                />
              )
            }
            footer={
              <NavListPresenter
                items={[
                  {
                    id: 'settings',
                    label: 'Settings',
                    icon: 'gear',
                    trailing: shortcutFor('settings.open'),
                  },
                ]}
                activeId=""
                compact={sidebarMode === 'rail'}
                onSelect={() => void runCommand('settings.open', undefined)}
              />
            }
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
          navigation.activeId === 'needs-me' ? (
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
      {settings && (
        <SettingsContainer
          request={settings}
          onClose={() => setSettings(null)}
        />
      )}
    </>
  );
}
