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
  quickOpenNote,
  QUICK_OPEN_PLACEHOLDER,
  searchSections,
  type QuickOpenRow,
} from '../view-models/quickOpen';
import { runPaletteCalls } from './paletteCalls';
import { runCommand, useCommandHandler } from './useCommands';
import { useJiraTextSearch } from './useJiraTextSearch';
import { useNow } from './useNow';
import { usePaletteRows, usePaletteSheet } from './usePaletteSheet';
import { useEffectiveKeymap, usePlatform } from './usePlatform';
import { useSearchPills } from './useSearchPills';
import { useTabsView } from './useTabs';
import { issueTabs, recentIssues } from '../../shared/tabs';

/**
 * ⌘P's state, rows and keys: the finder on issues (docs/ui-structure.md ›
 * Finders). ⌫ in its empty field goes back to ⌘K, what was typed carried
 * either way.
 */
export function useQuickOpen() {
  const { platform } = usePlatform();
  const keymap = useEffectiveKeymap();
  const now = useNow();
  const view = useTabsView();
  const sheet = usePaletteSheet();
  const { open, close, setActiveId } = sheet;
  const [query, setQuery] = useState('');
  const clearActive = () => setActiveId(undefined);
  const pills = useSearchPills({ query, setQuery, clearActive });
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

  const show = () => {
    pills.reset();
    // From ⌘K: what was typed there.
    setQuery(sheet.show() ?? '');
  };
  useCommandHandler('view.quickOpen', () => (open ? close() : show()));
  useEffect(() => sheet.track(query), [sheet, query]);

  const tabs = useMemo(
    () => new Map(issueTabs(view).map((tab) => [tab.key, tab])),
    [view],
  );
  const recent = useMemo(() => recentIssues(view), [view]);
  const recentAt = useMemo(
    () => new Map(recent.map((r) => [r.key, r.at])),
    [recent],
  );
  // The project a bare number belongs to: the last issue opened, else yours.
  const project =
    view.issues[recent[0]?.key ?? '']?.projectKey ??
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
    if (row.advanced !== undefined) {
      void runCommand('search.open', { query: row.advanced });
      return;
    }
    runPaletteCalls([openIssueCall(row.key, how)]);
  };

  // The app's own keys for these: Open in browser (⌘↵), Open in tab (⌘T,
  // in the background here), Pin.
  const pinBinding = keymap['tabs.togglePin'];
  const browserBinding = keymap['issues.openInBrowser'];
  const tabBinding = keymap['issues.openInTab'];
  const pressed = (binding: string | undefined, event: KeyPress) =>
    !!binding && matchesBinding(binding, event, platform);

  const { active, onKeyDown, hover } = usePaletteRows(sheet, flat, {
    onEnter: (row, event) => {
      openRow(row, pressed(browserBinding, event) ? 'jira' : 'show');
    },
    onKey: (event, row) => {
      if (pills.onKey(event)) return true;
      // ⌫ with nothing typed and no pill left: back to ⌘K, all of it.
      if (event.key === 'Backspace' && query === '') {
        event.preventDefault();
        void runCommand('view.focusSearch', undefined);
        return true;
      }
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

  return {
    open,
    query,
    pills: pills.groups,
    pillCursor: pills.cursor,
    pillDomId: pills.domId,
    sections: visible,
    activeId: pills.cursor ? undefined : active?.id,
    note: quickOpenNote(needle, project),
    placeholder: QUICK_OPEN_PLACEHOLDER,
    onQueryChange: (next: string) => {
      setQuery(next);
      pills.leave();
      clearActive();
    },
    onPill: pills.toggle,
    onKeyDown,
    onHover: hover,
    onRun: (id: string) => {
      const row = flat.find((candidate) => candidate.id === id);
      if (row) openRow(row, 'show');
    },
    onDismiss: close,
  };
}
