import { useMemo, useRef } from 'react';
import { epicTone } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { useCommandHandler } from '../hooks/useCommands';
import { useNavigation } from '../hooks/useNavigation';
import { usePersistentState } from '../hooks/usePersistentState';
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
import { IssuesPageContainer } from './IssuesPageContainer';
import { TitleBarContainer } from './TitleBarContainer';
import { WeekPageContainer } from './WeekPageContainer';
import { WeekSummaryContainer } from './WeekSummaryContainer';

// Named gaps: filled by real screens and the Inspector/Assistant later.
const MAIN_PLACEHOLDER = [0.62, 0.78, 0.54, 0.7];
const INSPECTOR_PLACEHOLDER = [0.5, 0.86, 0.72];

const EPIC_PREFIX = 'epic:';

export function WindowFrameContainer() {
  const navigation = useNavigation();
  const assigned = useIssueList('assigned');
  const searchRef = useRef<HTMLInputElement>(null);
  const [sidebarMode, setSidebarMode] = usePersistentState<SidebarMode>(
    'jiraAssistant.sidebar',
    'full',
  );
  const [inspectorOpen, setInspectorOpen] = usePersistentState(
    'jiraAssistant.inspector',
    true,
  );

  // This window's handlers for the view/nav commands. Buttons, shortcuts and
  // menu items all run these by id.
  useCommandHandler('view.toggleSidebar', () =>
    setSidebarMode((mode) => (mode === 'full' ? 'rail' : 'full')),
  );
  useCommandHandler('view.toggleInspector', () =>
    setInspectorOpen((open) => !open),
  );
  useCommandHandler('view.focusSearch', () => searchRef.current?.focus());
  useCommandHandler('nav.back', navigation.back);
  useCommandHandler('nav.forward', navigation.forward);

  const open = useMemo(
    () => (assigned.data ?? []).filter((i) => i.status.category !== 'done'),
    [assigned.data],
  );

  const navItems = navigation.items.map((item) =>
    item.id === 'needs-me' ? { ...item, badge: open.length } : item,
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
    main = (
      <IssuesPageContainer key="needs-me" viewId="needs-me" title="Needs me" />
    );
  } else if (navigation.activeId === 'week') {
    main = <WeekPageContainer />;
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
    <WindowFrameLayout
      sidebarMode={sidebarMode}
      inspectorOpen={inspectorOpen}
      titleBar={
        <TitleBarContainer
          sidebarMode={sidebarMode}
          inspectorOpen={inspectorOpen}
          canGoBack={navigation.canGoBack}
          canGoForward={navigation.canGoForward}
          searchRef={searchRef}
        />
      }
      sidebar={
        <SidebarLayout
          primary={
            <NavListPresenter
              items={navItems}
              activeId={navigation.activeId}
              compact={sidebarMode === 'rail'}
              onSelect={navigation.go}
            />
          }
          sections={
            <EpicNavPresenter
              heading="Epics"
              items={epics}
              activeId={navigation.activeId}
              compact={sidebarMode === 'rail'}
              onSelect={navigation.go}
            />
          }
        />
      }
      main={main}
      inspector={
        navigation.activeId === 'week' ? (
          <WeekSummaryContainer />
        ) : (
          <PlaceholderPresenter
            lines={INSPECTOR_PLACEHOLDER}
            density="compact"
          />
        )
      }
    />
  );
}
