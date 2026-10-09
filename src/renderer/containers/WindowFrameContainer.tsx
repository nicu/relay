import { useRef } from 'react';
import { useAppCommands } from '../hooks/useAppCommands';
import { useNavigation } from '../hooks/useNavigation';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useShortcuts } from '../hooks/useShortcuts';
import { PageLayout } from '../layouts/PageLayout';
import {
  WindowFrameLayout,
  type SidebarMode,
} from '../layouts/WindowFrameLayout';
import { NavListPresenter } from '../presenters/NavListPresenter';
import { PageHeaderPresenter } from '../presenters/PageHeaderPresenter';
import { PlaceholderPresenter } from '../presenters/PlaceholderPresenter';
import { TitleBarContainer } from './TitleBarContainer';

// Named gaps: filled by real screens and the Inspector/Assistant later.
const MAIN_PLACEHOLDER = [0.62, 0.78, 0.54, 0.7];
const INSPECTOR_PLACEHOLDER = [0.5, 0.86, 0.72];

export function WindowFrameContainer() {
  const { platform } = usePlatform();
  const navigation = useNavigation();
  const searchRef = useRef<HTMLInputElement>(null);
  const [sidebarMode, setSidebarMode] = usePersistentState<SidebarMode>(
    'jiraAssistant.sidebar',
    'full',
  );
  const [inspectorOpen, setInspectorOpen] = usePersistentState(
    'jiraAssistant.inspector',
    true,
  );

  const toggleSidebar = () =>
    setSidebarMode((mode) => (mode === 'full' ? 'rail' : 'full'));
  const toggleInspector = () => setInspectorOpen((open) => !open);
  const focusSearch = () => searchRef.current?.focus();

  useShortcuts(platform, [
    { key: '\\', run: toggleSidebar },
    { key: '\\', alt: true, run: toggleInspector },
    { key: 'k', run: focusSearch },
    { key: '[', run: navigation.back },
    { key: ']', run: navigation.forward },
  ]);

  useAppCommands({
    'toggle-sidebar': toggleSidebar,
    'toggle-inspector': toggleInspector,
    'focus-search': focusSearch,
    'go-back': navigation.back,
    'go-forward': navigation.forward,
  });

  return (
    <WindowFrameLayout
      sidebarMode={sidebarMode}
      inspectorOpen={inspectorOpen}
      titleBar={
        <TitleBarContainer
          sidebarMode={sidebarMode}
          onToggleSidebar={toggleSidebar}
          inspectorOpen={inspectorOpen}
          onToggleInspector={toggleInspector}
          canGoBack={navigation.canGoBack}
          canGoForward={navigation.canGoForward}
          onBack={navigation.back}
          onForward={navigation.forward}
          searchRef={searchRef}
        />
      }
      sidebar={
        <NavListPresenter
          items={navigation.items}
          activeId={navigation.activeId}
          compact={sidebarMode === 'rail'}
          onSelect={navigation.go}
        />
      }
      main={
        <PageLayout
          header={<PageHeaderPresenter title={navigation.active.label} />}
          body={<PlaceholderPresenter lines={MAIN_PLACEHOLDER} />}
        />
      }
      inspector={
        <PlaceholderPresenter lines={INSPECTOR_PLACEHOLDER} density="compact" />
      }
    />
  );
}
