import { useEffect, useMemo, useState } from 'react';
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
import { useIssueSearch, usePeopleSearch } from '../data/useIssueSearch';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { usePaletteRows, usePaletteSheet } from '../hooks/usePaletteSheet';
import { useEffectiveKeymap, usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTabs } from '../hooks/useTabs';
import {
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
const MAX_PEOPLE = 8;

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
  /** The person a By… pill is picking. */
  person?: PickedPerson;
}

/**
 * ⌘P Go to issue: recently opened issues first, each marked open or pinned,
 * then My work; typing searches stored issues as ⌘K does (operators,
 * completed as they're typed, and where else each matched), then Jira. A
 * number alone jumps to that issue in your project (2318 → ONE-2318).
 * Pills under the field add operators without typing them: where the
 * words match, who (picked from the people on stored issues) and which
 * issues; Tab walks them, ↵ toggles, ⌫ in an empty field takes the last
 * one off.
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
  // A By… pill choosing its person: the field filters people meanwhile,
  // the words typed before wait here.
  const [picking, setPicking] = useState<{
    operator: PersonOperator;
    words: string;
  }>();
  const [pillCursor, setPillCursor] = useState<string>();
  const [jira, setJira] = useState<{ query: string; issues: Issue[] }>();
  const assigned = useIssueList('assigned');
  const typed = picking ? picking.words : query;
  const needle = typed.trim().toLowerCase();
  const effective = pillQuery(typed, pills).trim();
  const searching = !!needle || hasPills(pills);
  // The same search as ⌘K's, on what was typed and the pills.
  const search = useIssueSearch(
    open && !picking && !NUMBER.test(needle) ? effective : '',
    20,
  );
  const people = usePeopleSearch(picking ? query : '', MAX_PEOPLE);
  // Operators (`from:me`, `is:open`) filter what's stored; Jira's text
  // search can't take them, and summaries highlight the words alone.
  const operators = hasSearchOperators(effective);
  const words = hasSearchOperators(needle) ? searchFreeText(needle) : needle;

  const show = (group?: string) => {
    setGroupId(group);
    setQuery('');
    setFilter('all');
    setPills(NO_PILLS);
    setPicking(undefined);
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
    if (!open || needle.length < 2 || NUMBER.test(needle) || operators) return;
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
        selected: !!person || picking?.operator === pill.id,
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

  const endPicking = () => {
    if (picking) setQuery(picking.words);
    setPicking(undefined);
    setActiveId(undefined);
  };
  const togglePill = (id: string) => {
    const [kind, value] = id.split(':');
    setActiveId(undefined);
    if (kind === 'scope') {
      const scope = value as SearchPills['scope'];
      setPills({ ...pills, scope: pills.scope === scope ? undefined : scope });
    } else if (kind === 'person') {
      const operator = value as PersonOperator;
      if (picking) endPicking();
      // Words typed first are who: By with `ana` typed is by:ana.
      const typedWords = picking ? null : splitWords(query);
      if (pills.people[operator]) {
        const { [operator]: _, ...rest } = pills.people;
        setPills({ ...pills, people: rest });
      } else if (typedWords?.words) {
        const name = typedWords.words;
        setPills({
          ...pills,
          people: { ...pills.people, [operator]: { value: name, name } },
        });
        setQuery(typedWords.rest && `${typedWords.rest} `);
      } else if (picking?.operator !== operator) {
        setPicking({ operator, words: picking?.words ?? query });
        setQuery('');
      }
    } else if (kind === 'state') {
      setPills({ ...pills, notDone: !pills.notDone });
    } else {
      const next = value as TabFilter;
      setFilter(filter === next ? 'all' : next);
    }
  };
  const pickPerson = (person: PickedPerson) => {
    if (!picking) return;
    setPills({
      ...pills,
      people: { ...pills.people, [picking.operator]: person },
    });
    endPicking();
  };

  const sections: QuickOpenSectionView[] = [];
  const pickingPill = PERSON_PILLS.find((p) => p.id === picking?.operator);
  if (open && pickingPill) {
    // You first, as `me`, then the people on stored issues.
    const typedName = query.trim().toLowerCase();
    const account =
      connection.status === 'connected' ? connection.account : null;
    const mine =
      account &&
      (!typedName ||
        'me'.startsWith(typedName) ||
        account.name
          .toLowerCase()
          .split(/\s+/)
          .some((word) => word.startsWith(typedName)))
        ? [
            {
              id: 'person:me',
              key: '',
              icon: 'person' as const,
              label: `${account.name} (you)`,
              person: { value: 'me', name: 'me' },
            },
          ]
        : [];
    const others = (people.data ?? [])
      .filter((person) => !account || person.id !== account.id)
      .map((person): Row => ({
        id: `person:${person.id ?? person.name}`,
        key: '',
        icon: 'person',
        label: person.name,
        person: { value: person.name, name: person.name },
      }));
    sections.push({
      id: 'people',
      title: pickingPill.title,
      rows: [...mine, ...others],
    });
  } else if (open && !searching) {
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
      const issue = view.issues[key];
      top.push(
        issue
          ? rowOf(issue, 'jump')
          : { id: `jump:${key}`, key, icon: 'search', label: `Go to ${key}` },
      );
    }
    const matches = (search.data ?? []).filter(passes).slice(0, MAX_MATCHES);
    const shown = new Set([
      ...top.map((r) => r.key),
      ...matches.map((i) => i.key),
    ]);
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
    const shownWords = splitWords(typed).words;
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
    if (row.person) {
      pickPerson(row.person);
      return;
    }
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
  const { active, onKeyDown } = usePaletteRows(sheet, flat, {
    onEnter: (row, event) => {
      openRow(row, pressed(browserBinding, event) ? 'jira' : 'show');
    },
    onKey: (event, row) => {
      // Tab walks the pills, ↵ toggles the one it's on; ↑↓ go back to rows.
      if (event.key === 'Tab') {
        event.preventDefault();
        const index = pillCursor ? pillIds.indexOf(pillCursor) : -1;
        const step = event.shiftKey ? -1 : 1;
        const next =
          index < 0
            ? step === 1
              ? 0
              : pillIds.length - 1
            : (index + step + pillIds.length) % pillIds.length;
        setPillCursor(pillIds[next]);
        return true;
      }
      if (pillCursor && event.key === 'Enter') {
        event.preventDefault();
        togglePill(pillCursor);
        return true;
      }
      if (pillCursor && /^Arrow(Up|Down)$/.test(event.key)) {
        setPillCursor(undefined);
        return false;
      }
      if (event.key === 'Escape' && (pillCursor || picking)) {
        event.preventDefault();
        if (pillCursor) setPillCursor(undefined);
        else endPicking();
        return true;
      }
      // ⌫ in an empty field: back out of picking, else the last pill off.
      if (event.key === 'Backspace' && query === '') {
        if (picking) endPicking();
        else if (hasPills(pills)) setPills(withoutLast(pills));
        else if (filter !== 'all') setFilter('all');
        else return false;
        event.preventDefault();
        setActiveId(undefined);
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

  if (!open) return null;

  const caps = (binding: string) => bindingKeys(binding, platform);
  const hints = picking
    ? [
        { keys: ['↑', '↓'], label: 'Move' },
        { keys: ['↵'], label: 'Pick' },
        { keys: ['esc'], label: 'Back' },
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
      activeId={active?.id}
      hints={keyHintsShown ? hints : undefined}
      note={
        needle
          ? SEARCH_NOTE
          : project
            ? `Type 2318 to jump to ${project}-2318`
            : undefined
      }
      placeholder={
        pickingPill
          ? `${pickingPill.title}… (a name)`
          : groupId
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
