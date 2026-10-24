import { useEffect, useRef } from 'react';
import {
  issueOfPage,
  issuePage,
  neighbourOf,
  type IssueTab,
  type TabsView,
} from '../../shared/tabs';
import { runCommand, useCommandHandler } from './useCommands';
import type { useNavigation } from './useNavigation';
import { readStore, useStore } from './useStore';
import { openIssueLinks } from './useTabs';

/**
 * The window's tab handlers (⌘W, next / previous, a group's commands), and
 * the history kept in step with the tabs: main hears the page shown, undo
 * revisits pages, closed tabs leave the history. `onEditGroup` opens a
 * group's editor.
 */
export function useTabCommands({
  navigation,
  tabs,
  activeIssue,
  onEditGroup,
}: {
  navigation: ReturnType<typeof useNavigation>;
  tabs: TabsView;
  activeIssue: string | null;
  onEditGroup: (id: string) => void;
}) {
  // Only with a tab shown, so ⌘K doesn't offer it otherwise; the window
  // has its own command (⌘W).
  useCommandHandler(
    'tabs.closeActive',
    () => {
      if (activeIssue) void runCommand('tabs.close', { keys: [activeIssue] });
    },
    !!activeIssue,
  );
  const stepTab = (step: 1 | -1) => {
    const keys = tabs.tabs.map((tab) => tab.key);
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
  // Group commands without an id act on the shown tab's group.
  const groupOf = (id?: string) =>
    id ?? tabs.tabs.find((t) => t.key === activeIssue)?.groupId;
  useCommandHandler('tabs.editGroup', (params) => {
    const id = groupOf(params?.id);
    if (id) onEditGroup(id);
  });
  useCommandHandler('tabs.newInGroup', (params) => {
    const id = groupOf(params?.id);
    if (id) void runCommand('view.quickOpen', { groupId: id });
  });
  useCommandHandler('tabs.openGroupLinks', (params) => {
    const id = groupOf(params?.id);
    if (!id) return;
    void openIssueLinks(
      tabs.tabs.filter((t) => t.groupId === id).map((t) => t.key),
    );
  });
  useCommandHandler('issue.openLinks', (params) => {
    const key = params?.key ?? activeIssue;
    if (key) void openIssueLinks([key]);
  });
  // Main knows the page shown: undo returns to it, and tab commands that
  // name no tab (⌘K, MCP) act on the one shown. Back and forward go with
  // it, so a reload or restart keeps them ("Where you left off").
  useEffect(() => {
    void runCommand('nav.shown', {
      page: navigation.activeId,
      history: navigation.history,
    });
  }, [navigation.activeId, navigation.history]);
  // Undo / redo, back to where the step was made. A tab closed since is
  // gone: its step just undoes where you are.
  useCommandHandler('nav.revisit', ({ page }) => {
    const key = issueOfPage(page);
    if (
      key &&
      key !== readStore('issues.preview') &&
      !readStore('issues.tabs').tabs.some((t) => t.key === key)
    ) {
      return;
    }
    navigation.go(page);
  });

  // A closed tab leaves the history; closing the one shown goes back to the
  // page before it, else (none left) to the tab beside it.
  const previousTabs = useRef<IssueTab[]>(tabs.tabs);
  const { remove } = navigation;
  useEffect(() => {
    const before = previousTabs.current;
    previousTabs.current = tabs.tabs;
    const left = new Set(tabs.tabs.map((tab) => tab.key));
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
  }, [tabs.tabs, activeIssue, remove]);

  // A preview replaced or closed leaves the history like a closed tab; one
  // kept in a tab stays.
  const preview = useStore('issues.preview');
  const previousPreview = useRef(preview);
  useEffect(() => {
    const before = previousPreview.current;
    previousPreview.current = preview;
    if (!before || before === preview) return;
    if (tabs.tabs.some((tab) => tab.key === before)) return;
    remove([issuePage(before)]);
  }, [preview, tabs.tabs, remove]);
}
