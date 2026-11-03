import { useEffect, useMemo, useState } from 'react';
import {
  hasSearchOperators,
  pillQuery,
  searchFreeText,
} from '../../shared/issue-search';
import { matchesBinding, type KeyPress } from '../../shared/keymap';
import {
  openIssueCall,
  quickOpenSearches,
  type OpenHow,
} from '../../shared/quick-open';
import { useIssueList } from '../data/useIssueList';
import { useIssueSearch } from '../data/useIssueSearch';
import {
  browseSections,
  quickOpenHints,
  quickOpenNote,
  quickOpenPlaceholder,
  searchSections,
  type QuickOpenRow,
} from '../view-models/quickOpen';
import { runPaletteCalls } from './paletteCalls';
import { runCommand, useCommandHandler } from './useCommands';
import { useJiraTextSearch } from './useJiraTextSearch';
import { useKeyHintsShown } from './useKeyHintsShown';
import { useNow } from './useNow';
import { usePaletteRows, usePaletteSheet } from './usePaletteSheet';
import { useEffectiveKeymap, usePlatform } from './usePlatform';
import { useQuickOpenPills } from './useQuickOpenPills';
import { useTabs } from './useTabs';

/**
 * ⌘P's state, rows and keys. `standalone` is the spotlight's window: always
 * shown, reset as the window shows; closing hides the window, and a picked
 * issue shows in the main window.
 */
export function useQuickOpen(standalone: boolean) {
  const keyHintsShown = useKeyHintsShown();
  const { platform } = usePlatform();
  const keymap = useEffectiveKeymap();
  const now = useNow();
  const { view } = useTabs();
  const palette = usePaletteSheet();
  // In the spotlight, closing puts the window away.
  const sheet = standalone
    ? { ...palette, close: () => void runCommand('spotlight.hide', undefined) }
    : palette;
  const { open, close, setActiveId } = sheet;
  const [groupId, setGroupId] = useState<string>();
  const [query, setQuery] = useState('');
  const clearActive = () => setActiveId(undefined);
  const pills = useQuickOpenPills({ query, setQuery, clearActive });
  const assigned = useIssueList('assigned');
  const needle = query.trim().toLowerCase();
  const effective = pillQuery(query, pills.pills).trim();
  // Nothing typed, the tab filter and Not done browse (`browseIssues`).
  const searching = quickOpenSearches(needle, pills.pills);
  // The same search as ⌘K's, on what was typed and the pills.
  const search = useIssueSearch(open ? effective : '', 20);
  // Operators (`from:me`, `is:open`) filter what's stored; Jira's text
  // search can't take them, and summaries highlight the words alone.
  const operators = hasSearchOperators(effective);
  const words = hasSearchOperators(needle) ? searchFreeText(needle) : needle;
  const jira = useJiraTextSearch(needle, open && !operators);

  const show = (group?: string) => {
    setGroupId(group);
    setQuery('');
    pills.reset();
    sheet.show();
  };
  useCommandHandler(
    'view.quickOpen',
    (params) => (open ? close() : show(params?.groupId)),
    !standalone,
  );
  // The spotlight: shown from the start, and empty and focused each time
  // its window shows.
  const focusField = () =>
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('[data-autofocus]')?.focus(),
    );
  useEffect(() => {
    if (!standalone) return;
    show();
    focusField();
    // Once, as the spotlight's window mounts.
  }, []);
  useCommandHandler(
    'spotlight.shown',
    () => {
      show();
      focusField();
    },
    standalone,
  );

  const tabs = useMemo(
    () => new Map(view.tabs.map((tab) => [tab.key, tab])),
    [view.tabs],
  );
  const recentAt = useMemo(
    () => new Map(view.recent.map((r) => [r.key, r.at])),
    [view.recent],
  );
  // The project a bare number belongs to: the last issue opened, else yours.
  const project =
    view.issues[view.recent[0]?.key ?? '']?.projectKey ??
    assigned.data?.[0]?.projectKey;

  const context = { tabs, recentAt, words, now };
  const sections = !open
    ? []
    : searching
      ? searchSections(
          {
            query,
            needle,
            operators,
            pills: pills.pills,
            filter: pills.filter,
            project,
            view,
            found: search.data,
            jira,
            standalone,
          },
          context,
        )
      : browseSections(view, assigned.data ?? [], context, {
          filter: pills.filter,
          notDone: pills.pills.notDone,
        });
  const visible = sections.filter((section) => section.rows.length > 0);
  const flat = visible.flatMap((section) => section.rows);

  const openRow = (row: QuickOpenRow, how: OpenHow) => {
    if (row.pill) {
      pills.toggle(row.pill);
      return;
    }
    if (row.complete !== undefined) {
      setQuery(row.complete);
      clearActive();
      return;
    }
    close();
    if (row.operators) {
      void runCommand('settings.open', { section: 'search' });
      return;
    }
    runPaletteCalls([openIssueCall(row.key, how, { standalone, groupId })]);
  };

  // The app's own keys for these: Open in browser (⌘↵), Open in tab (⌘T,
  // in the background here), Pin.
  const pinBinding = keymap['tabs.togglePin'];
  const browserBinding = keymap['issue.openInBrowser'];
  const tabBinding = keymap['issue.openInTab'];
  const pressed = (binding: string | undefined, event: KeyPress) =>
    !!binding && matchesBinding(binding, event, platform);

  const { active, onKeyDown } = usePaletteRows(sheet, flat, {
    onEnter: (row, event) => {
      openRow(row, pressed(browserBinding, event) ? 'jira' : 'show');
    },
    onKey: (event, row) => {
      if (pills.onKey(event)) return true;
      if (pressed(tabBinding, event)) {
        event.preventDefault();
        if (row?.key) openRow(row, 'background');
        return true;
      }
      if (!pressed(pinBinding, event)) return false;
      event.preventDefault();
      if (row?.key) {
        void runCommand('tabs.setPinned', {
          key: row.key,
          pinned: !tabs.get(row.key)?.pinned,
        });
      }
      return true;
    },
  });

  const hints = quickOpenHints(
    !!pills.cursor,
    { tab: tabBinding, pin: pinBinding, browser: browserBinding },
    platform,
  );

  const material =
    platform === 'linux' ? ('solid' as const) : ('glass' as const);

  return {
    open,
    query,
    pills: pills.groups,
    pillCursor: pills.cursor,
    sections: visible,
    activeId: pills.cursor ? undefined : active?.id,
    hints: keyHintsShown ? hints : undefined,
    note: quickOpenNote(needle, project),
    placeholder: quickOpenPlaceholder(groupId, view.groups),
    onQueryChange: (next: string) => {
      setQuery(next);
      pills.leave();
      clearActive();
    },
    onPill: pills.toggle,
    onKeyDown,
    onHover: setActiveId,
    onRun: (id: string) => {
      const row = flat.find((candidate) => candidate.id === id);
      if (row) openRow(row, 'show');
    },
    onDismiss: close,
    // The window has the system's frosted glass on macOS and Windows.
    inline: standalone ? material : undefined,
  };
}
