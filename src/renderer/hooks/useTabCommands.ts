import { useEffect } from 'react';
import { pageOf, tabShowing } from '../../shared/tabs';
import { runCommand, useCommandHandler } from './useCommands';
import type { Navigation } from './useNavigation';
import { readStore } from './useStore';
import { openIssueLinks } from './useTabs';

/**
 * The window's tab handlers (⌘W, next / previous, pin, an issue's links),
 * and main told which page and tab show: undo returns to them, tab commands
 * without an id act on the tab.
 */
export function useTabCommands({ navigation }: { navigation: Navigation }) {
  const { activeTab, tabs } = navigation;
  const stepTab = (step: 1 | -1) => {
    const ids = tabs.tabs.map((tab) => tab.id);
    if (ids.length === 0) return;
    const index = activeTab ? ids.indexOf(activeTab.id) : -1;
    const edge = step === 1 ? 0 : ids.length - 1;
    const next = index < 0 ? edge : (index + step + ids.length) % ids.length;
    navigation.show(ids[next]);
  };
  // ⌘1–⌘8 the strip's tabs in order, ⌘9 its last, as a browser's.
  const showAt = (index: number) => {
    const tab = tabs.tabs.at(index);
    if (tab) navigation.show(tab.id);
  };
  useCommandHandler('tabs.showAt', ({ n }) => showAt(n - 1));
  useCommandHandler('tabs.showLast', () => showAt(-1));
  useCommandHandler('tabs.next', () => stepTab(1));
  useCommandHandler('tabs.previous', () => stepTab(-1));
  useCommandHandler(
    'tabs.togglePin',
    () => {
      if (activeTab)
        void runCommand('tabs.setPinned', {
          id: activeTab.id,
          pinned: !activeTab.pinned,
        });
    },
    !!activeTab,
  );
  useCommandHandler('issues.openWebLinks', ({ key }) => {
    void openIssueLinks([key]);
  });
  // Main knows the page and tab shown: undo returns to them, and tab
  // commands that name no tab (⌘K, MCP) act on it; a restart opens it
  // again ("Where you left off").
  useEffect(() => {
    void runCommand('nav.shown', {
      page: navigation.activeId,
      tab: activeTab?.id ?? null,
    });
  }, [navigation.activeId, activeTab?.id]);
  // Undo / redo, back to where the step was made: the tab showing it (one
  // an undo just reopened), else this tab goes there.
  useCommandHandler('nav.revisit', ({ page }) => {
    if (activeTab && pageOf(activeTab) === page) return;
    const showing = tabShowing(readStore('tabs'), page);
    if (showing) navigation.show(showing.id);
    else navigation.go(page);
  });
}
