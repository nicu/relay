import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type { Issue, IssueSearchResult } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import { isIssueKey } from '../../shared/issue-key';
import {
  hasSearchOperators,
  searchFreeText,
  searchSuggestions,
} from '../../shared/issue-search';
import {
  bindingKeys,
  matchesBinding,
  type KeyPress,
} from '../../shared/keymap';
import { matchIn } from '../../shared/text-match';
import { epicView, statusKind } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { useIssueSearch } from '../data/useIssueSearch';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useNow } from '../hooks/useNow';
import { usePaletteRows, usePaletteSheet } from '../hooks/usePaletteSheet';
import { usePeopleMenu } from '../hooks/usePeopleMenu';
import { useEffectiveKeymap, usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTabs } from '../hooks/useTabs';
import {
  pillDomId,
  QuickOpenPresenter,
  type QuickOpenPillView,
  type QuickOpenRowView,
  type QuickOpenSectionView,
} from '../presenters/QuickOpenPresenter';
import { issueTypeView } from '../view/issueShape';
import { matchExcerpt, SEARCH_NOTE } from '../view/issueSearchShape';
import {
  hasPills,
  NO_PILLS,
  PERSON_PILLS,
  pillQuery,
  SCOPES,
  splitWords,
  withoutLast,
  type PersonOperator,
  type PickedPerson,
  type SearchPills,
} from '../view/searchPills';

const LIST_ID = 'quick-open-list';
const MAX_RECENT = 8;
const MAX_MINE = 6;
const MAX_MATCHES = 12;
/** Jira is asked once typing pauses this long. */
const JIRA_DELAY = 350;
const NUMBER = /^\d+$/;

/** Which issues show: all, or only those with a tab (or pinned). */
type TabFilter = 'all' | 'open' | 'pinned';

interface Row extends QuickOpenRowView {
  /** The issue it opens; a lookup row opens a key Jira may not have. */
  key: string;
  /** A search operator's row: the query it completes to, staying open. */
  complete?: string;
  /** All search operators…: Settings › Search. */
  operators?: true;
  /** A pill it puts on (Look for … in Comments). */
  pill?: string;
}

/**
 * ⌘P Go to issue: recently opened issues first, each marked open or pinned,
 * then My work; typing searches stored issues as ⌘K does (operators,
 * completed as they're typed, and where else each matched), then Jira. A
 * number alone offers that issue in your project first (2318 → ONE-2318),
 * then the issues it numbers elsewhere and the text holding it.
 * Pills under the field add operators without typing them: where the
 * words match, who (what was typed, else the people menu) and which
 * issues. Tab steps into them (← → move, ↵ or Space toggles, ⌫ takes one
 * off, ↓ Tab or Esc back to the results, typing back to the field); ⌫ in
 * an empty field takes the last one off.
 */
export function QuickOpenContainer({
  standalone = false,
}: {
  /**
   * In the spotlight's window (⌥Space from anywhere): always shown, reset
   * as the window shows; closing hides the window, and a picked issue
   * shows in the main window.
   */
  standalone?: boolean;
} = {}) {
  // The key bar follows Show key hints (⌘/), as every list's does.
  const keyHintsShown = useStore('app.preferences')?.keyHints !== false;
  const { platform } = usePlatform();
  const keymap = useEffectiveKeymap();
  const now = useNow();
  const { view } = useTabs();
  const connection = useStore('jira.connection');
  const me = connection.status === 'connected' ? connection.account.id : null;
  const peopleMenu = usePeopleMenu();
  const openMenu = useContextMenu();
  const palette = usePaletteSheet();
  // In the spotlight, closing puts the window away.
  const sheet = standalone
    ? { ...palette, close: () => void runCommand('spotlight.hide', undefined) }
    : palette;
  const { open, close, setActiveId } = sheet;
  const [groupId, setGroupId] = useState<string>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TabFilter>('all');
  const [pills, setPills] = useState<SearchPills>(NO_PILLS);
  // The pill the keyboard is on, while in the pills (focus stays in the
  // field, as for the rows).
  const [pillCursor, setPillCursor] = useState<string>();
  const [jira, setJira] = useState<{ query: string; issues: Issue[] }>();
  const assigned = useIssueList('assigned');
  const needle = query.trim().toLowerCase();
  const effective = pillQuery(query, pills).trim();
  const searching = !!needle || hasPills(pills);
  // The same search as ⌘K's, on what was typed and the pills.
  const search = useIssueSearch(open ? effective : '', 20);
  // Operators (`from:me`, `is:open`) filter what's stored; Jira's text
  // search can't take them, and summaries highlight the words alone.
  const operators = hasSearchOperators(effective);
  const words = hasSearchOperators(needle) ? searchFreeText(needle) : needle;

  const show = (group?: string) => {
    setGroupId(group);
    setQuery('');
    setFilter('all');
    setPills(NO_PILLS);
    setPillCursor(undefined);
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

  // Jira, once typing pauses: what isn't stored yet.
  useEffect(() => {
    if (!open || needle.length < 2 || operators) return;
    const timer = setTimeout(() => {
      runCommand('issues.textSearch', { text: needle })
        .then((issues) => setJira({ query: needle, issues: issues ?? [] }))
        .catch(() => setJira({ query: needle, issues: [] }));
    }, JIRA_DELAY);
    return () => clearTimeout(timer);
  }, [open, needle, operators]);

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

  const passes = (issue: Issue) =>
    filter === 'all' ||
    (filter === 'open' && tabs.has(issue.key)) ||
    (filter === 'pinned' && !!tabs.get(issue.key)?.pinned);

  const rowOf = (issue: Issue | IssueSearchResult, section: string): Row => {
    const tab = tabs.get(issue.key);
    const at = recentAt.get(issue.key);
    return {
      id: `${section}:${issue.key}`,
      key: issue.key,
      issueKey: issue.key,
      type: issueTypeView(issue.type),
      status: statusKind(issue.status),
      label: issue.summary,
      match: words ? matchIn(issue.summary, words) : undefined,
      excerpt: 'match' in issue ? matchExcerpt(issue) : undefined,
      epic: issue.epic && epicView(issue.epic),
      mark: tab ? (tab.pinned ? 'pinned' : 'open') : undefined,
      meta: at ? formatAge(at, now) : undefined,
    };
  };

  // The pills, in groups: where the words match, who, which issues.
  const pillGroups: QuickOpenPillView[][] = [
    SCOPES.map((scope) => ({
      id: `scope:${scope.id}`,
      label: scope.label,
      selected: pills.scope === scope.id,
    })),
    PERSON_PILLS.map((pill) => {
      const person = pills.people[pill.id];
      return {
        id: `person:${pill.id}`,
        label: person ? `${pill.prefix} ${person.name}` : pill.label,
        selected: !!person,
        removable: !!person,
      };
    }),
    [
      { id: 'state:open', label: 'Not done', selected: pills.notDone },
      { id: 'tabs:open', label: 'In tabs', selected: filter === 'open' },
      { id: 'tabs:pinned', label: 'Pinned', selected: filter === 'pinned' },
    ],
  ];
  const pillIds = pillGroups.flat().map((pill) => pill.id);

  const setPerson = (operator: PersonOperator, person?: PickedPerson) => {
    const { [operator]: _, ...rest } = pills.people;
    setPills({
      ...pills,
      people: person ? { ...rest, [operator]: person } : rest,
    });
  };
  // No words typed: who, from the people menu (as an assignee's), under
  // the pill.
  const choosePerson = async (operator: PersonOperator) => {
    const pill = PERSON_PILLS.find((p) => p.id === operator)!;
    const menu = await peopleMenu({
      label: pill.title,
      nobody: operator === 'assignee' ? 'Unassigned' : undefined,
      pick: (person) =>
        setPerson(
          operator,
          person === null
            ? { value: 'none', name: 'nobody' }
            : person.id === me
              ? { value: 'me', name: 'me' }
              : { value: person.name, name: person.name },
        ),
    });
    void openMenu(
      menu.entries,
      document.getElementById(pillDomId(`person:${operator}`)) ?? undefined,
      menu.options,
    );
  };
  const togglePill = (id: string) => {
    const [kind, value] = id.split(':');
    setActiveId(undefined);
    if (kind === 'scope') {
      const scope = value as SearchPills['scope'];
      setPills({ ...pills, scope: pills.scope === scope ? undefined : scope });
    } else if (kind === 'person') {
      const operator = value as PersonOperator;
      // Words typed first are who: By with `ana` typed is by:ana.
      const typed = splitWords(query);
      if (pills.people[operator]) {
        setPerson(operator);
      } else if (typed.words) {
        setPerson(operator, { value: typed.words, name: typed.words });
        setQuery(typed.rest && `${typed.rest} `);
      } else {
        void choosePerson(operator);
      }
    } else if (kind === 'state') {
      setPills({ ...pills, notDone: !pills.notDone });
    } else {
      const next = value as TabFilter;
      setFilter(filter === next ? 'all' : next);
    }
  };
  const sections: QuickOpenSectionView[] = [];
  if (open && !searching) {
    const recent = view.recent
      .map((r) => view.issues[r.key])
      .filter((issue): issue is Issue => !!issue)
      .slice(0, MAX_RECENT);
    const shown = new Set(recent.map((i) => i.key));
    const mine = (assigned.data ?? [])
      .filter((i) => i.status.category !== 'done' && !shown.has(i.key))
      .slice(0, MAX_MINE);
    sections.push(
      {
        id: 'recent',
        title: 'Recent',
        rows: recent.map((i) => rowOf(i, 'recent')),
      },
      { id: 'mine', title: 'My work', rows: mine.map((i) => rowOf(i, 'mine')) },
    );
  } else if (open) {
    const top: Row[] = [];
    if (NUMBER.test(needle) && project) {
      const key = `${project}-${needle}`;
      const issue = view.issues[key] ?? search.data?.find((i) => i.key === key);
      // Not stored: a guess, offered only while no stored issue has that
      // number (PAY-404 for 404).
      const numbered = search.data?.some((i) => i.key.endsWith(`-${needle}`));
      if (issue) top.push(rowOf(issue, 'jump'));
      else if (!numbered)
        top.push({
          id: `jump:${key}`,
          key,
          icon: 'search',
          label: `Go to ${key}`,
        });
    }
    const jumped = new Set(top.map((r) => r.key));
    const matches = (search.data ?? [])
      .filter((i) => !jumped.has(i.key) && passes(i))
      .slice(0, MAX_MATCHES);
    const shown = new Set([...jumped, ...matches.map((i) => i.key)]);
    if (isIssueKey(needle.toUpperCase()) && !shown.has(needle.toUpperCase())) {
      const key = needle.toUpperCase();
      top.push({
        id: `jump:${key}`,
        key,
        icon: 'search',
        label: `Go to ${key}`,
      });
      shown.add(key);
    }
    const remote =
      jira?.query === needle
        ? jira.issues.filter((i) => !shown.has(i.key) && passes(i))
        : [];
    // The operator or value being typed, completed in place, as in ⌘K.
    const suggestions = searchSuggestions(query);
    const operatorRows: Row[] = suggestions.map((suggestion) => ({
      id: `operator:${suggestion.label}`,
      key: '',
      icon: 'filter',
      label: suggestion.label,
      meta: suggestion.hint,
      complete: suggestion.query,
    }));
    // Settings opens in the main window, out of the spotlight's sight.
    if ((suggestions.length > 0 || operators) && !standalone) {
      operatorRows.push({
        id: 'operators',
        key: '',
        icon: 'info',
        label: 'All search operators…',
        operators: true,
      });
    }
    const operatorSection = {
      id: 'operators',
      title: 'Search operators',
      rows: operatorRows,
    };
    // Plain words: what they could be, as rows (the pills, by keyboard).
    const shownWords = splitWords(query).words;
    const where: Row[] = shownWords
      ? [
          ...(pills.scope ? [] : SCOPES).map((scope): Row => ({
            id: `where:${scope.id}`,
            key: '',
            icon: 'filter',
            label: `“${shownWords}” in ${scope.label.toLowerCase()}`,
            pill: `scope:${scope.id}`,
          })),
          ...PERSON_PILLS.filter((pill) => !pills.people[pill.id]).map(
            (pill): Row => ({
              id: `where:${pill.id}`,
              key: '',
              icon: 'person',
              label: `${pill.title} “${shownWords}”`,
              pill: `person:${pill.id}`,
            }),
          ),
        ]
      : [];
    const completing = /\S*:\S*$/.test(query);
    sections.push(
      ...(completing ? [operatorSection] : []),
      { id: 'jump', title: 'Go to', rows: top },
      {
        id: 'best',
        title: 'Best matches',
        rows: matches.map((i) => rowOf(i, 'best')),
      },
      {
        id: 'jira',
        title: 'In Jira',
        rows: remote.map((i) => rowOf(i, 'jira')),
      },
      ...(completing ? [] : [operatorSection]),
      { id: 'where', title: 'Look for', rows: where },
    );
  }
  const visible = sections.filter((s) => s.rows.length > 0);
  const flat = visible.flatMap((s) => s.rows as Row[]);
  const openRow = (row: Row, how: 'show' | 'background' | 'jira') => {
    if (row.pill) {
      togglePill(row.pill);
      return;
    }
    if (row.complete !== undefined) {
      setQuery(row.complete);
      setActiveId(undefined);
      return;
    }
    close();
    if (row.operators) {
      void runCommand('settings.open', { section: 'search' });
      return;
    }
    if (how === 'jira') {
      void runCommand('issue.openInBrowser', { key: row.key });
    } else if (how === 'background') {
      void runCommand('tabs.open', { key: row.key, groupId });
    } else if (standalone) {
      void runCommand('spotlight.openIssue', { key: row.key });
    } else {
      void runCommand('issue.open', { key: row.key, groupId });
    }
  };

  // The app's own keys for these: Open in browser (⌘↵), Open in tab (⌘T,
  // in the background here), Pin.
  const pinBinding = keymap['tabs.togglePin'];
  const browserBinding = keymap['issue.openInBrowser'];
  const tabBinding = keymap['issue.openInTab'];
  const pressed = (binding: string | undefined, event: KeyPress) =>
    !!binding && matchesBinding(binding, event, platform);
  // The pills by keyboard: Tab (⇧Tab) steps in at the first (last); in
  // them ← → move, ↵ or Space toggles, ⌫ takes one off, and ↓, Tab or
  // Esc go back to the results; typing goes back to the field.
  const pillKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
    if (!pillCursor) {
      if (event.key === 'Tab' && plain) {
        event.preventDefault();
        setPillCursor(event.shiftKey ? pillIds.at(-1) : pillIds[0]);
        return true;
      }
      // ⌫ in an empty field: the last pill off.
      if (event.key === 'Backspace' && query === '' && plain) {
        if (hasPills(pills)) setPills(withoutLast(pills));
        else if (filter !== 'all') setFilter('all');
        else return false;
        event.preventDefault();
        setActiveId(undefined);
        return true;
      }
      return false;
    }
    const index = pillIds.indexOf(pillCursor);
    const pill = pillGroups.flat()[index];
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        const step = event.key === 'ArrowLeft' ? -1 : 1;
        setPillCursor(
          pillIds[(index + step + pillIds.length) % pillIds.length],
        );
        break;
      }
      case 'Enter':
      case ' ':
        togglePill(pillCursor);
        break;
      case 'Backspace':
      case 'Delete':
        if (pill?.selected) togglePill(pillCursor);
        break;
      case 'ArrowDown':
      case 'Tab':
      case 'Escape':
        setPillCursor(undefined);
        break;
      case 'ArrowUp':
        break;
      default:
        // Typing: back to the field, the key typed there.
        if (event.key.length === 1 && plain) setPillCursor(undefined);
        return false;
    }
    event.preventDefault();
    return true;
  };

  const { active, onKeyDown } = usePaletteRows(sheet, flat, {
    onEnter: (row, event) => {
      openRow(row, pressed(browserBinding, event) ? 'jira' : 'show');
    },
    onKey: (event, row) => {
      if (pillKey(event)) return true;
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

  if (!open) return null;

  const caps = (binding: string) => bindingKeys(binding, platform);
  const hints = pillCursor
    ? [
        { keys: ['←', '→'], label: 'Move' },
        { keys: ['↵'], label: 'Toggle' },
        { keys: ['⌫'], label: 'Remove' },
        { keys: ['↓'], label: 'Results' },
      ]
    : [
        { keys: ['↑', '↓'], label: 'Move' },
        { keys: ['↵'], label: 'Open' },
        { keys: ['⇥'], label: 'Filters' },
        ...(tabBinding
          ? [{ keys: caps(tabBinding), label: 'Background tab' }]
          : []),
        ...(pinBinding ? [{ keys: caps(pinBinding), label: 'Pin' }] : []),
        ...(browserBinding
          ? [{ keys: caps(browserBinding), label: 'Open in browser' }]
          : []),
      ];

  return (
    <QuickOpenPresenter
      query={query}
      pills={pillGroups}
      pillCursor={pillCursor}
      listId={LIST_ID}
      sections={visible}
      activeId={pillCursor ? undefined : active?.id}
      hints={keyHintsShown ? hints : undefined}
      note={
        needle
          ? SEARCH_NOTE
          : project
            ? `Type 2318 to jump to ${project}-2318`
            : undefined
      }
      placeholder={
        groupId
          ? `Open an issue in “${view.groups.find((g) => g.id === groupId)?.name ?? 'the group'}”…`
          : 'Go to issue…'
      }
      onQueryChange={(next) => {
        setQuery(next);
        setPillCursor(undefined);
        setActiveId(undefined);
      }}
      onPill={togglePill}
      onKeyDown={onKeyDown}
      onHover={setActiveId}
      onRun={(id) => {
        const row = flat.find((candidate) => candidate.id === id);
        if (row) openRow(row, 'show');
      }}
      onDismiss={close}
      // The window has the system's frosted glass on macOS and Windows.
      inline={
        standalone ? (platform === 'linux' ? 'solid' : 'glass') : undefined
      }
    />
  );
}
