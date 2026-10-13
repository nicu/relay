import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { Issue } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import { bindingKeys, matchesBinding } from '../../shared/keymap';
import { epicTone, statusKind } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { useIssueSearch } from '../data/useIssueSearch';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { useEffectiveKeymap, usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTabs } from '../hooks/useTabs';
import {
  QuickOpenPresenter,
  type QuickOpenFilter,
  type QuickOpenRowView,
  type QuickOpenSectionView,
} from '../presenters/QuickOpenPresenter';

const LIST_ID = 'quick-open-list';
const MAX_RECENT = 8;
const MAX_MINE = 6;
const MAX_MATCHES = 12;
/** Jira is asked once typing pauses this long. */
const JIRA_DELAY = 350;
const KEY = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;
const NUMBER = /^\d+$/;

interface Row extends QuickOpenRowView {
  /** The issue it opens; a lookup row opens a key Jira may not have. */
  key: string;
}

/** `[start, end)` of `needle` in `text`, for the highlight. */
function matchIn(text: string, needle: string): [number, number] | undefined {
  const at = text.toLowerCase().indexOf(needle);
  return at >= 0 ? [at, at + needle.length] : undefined;
}

/**
 * ⌘P Go to issue: recently opened issues first, each marked open or pinned,
 * then My work; typing searches stored issues, then Jira. A number alone
 * jumps to that issue in your project (2318 → ONE-2318).
 */
export function QuickOpenContainer() {
  const { platform } = usePlatform();
  const keymap = useEffectiveKeymap();
  const now = useNow();
  const { view } = useTabs();
  const connection = useStore('jira.connection');
  const me = connection.status === 'connected' ? connection.account.id : null;
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState<string>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<QuickOpenFilter>('all');
  const [activeId, setActiveId] = useState<string>();
  const [jira, setJira] = useState<{ query: string; issues: Issue[] }>();
  const returnFocus = useRef<Element | null>(null);
  const assigned = useIssueList('assigned');
  const needle = query.trim().toLowerCase();
  const search = useIssueSearch(open && !NUMBER.test(needle) ? needle : '', 20);

  const show = (group?: string) => {
    returnFocus.current = document.activeElement;
    setGroupId(group);
    setQuery('');
    setFilter('all');
    setActiveId(undefined);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    const back = returnFocus.current;
    returnFocus.current = null;
    if (back instanceof HTMLElement && back.isConnected) back.focus();
  };
  useCommandHandler('view.quickOpen', (params) =>
    open ? close() : show(params?.groupId),
  );

  // Jira, once typing pauses: what isn't stored yet.
  useEffect(() => {
    if (!open || needle.length < 2 || NUMBER.test(needle)) return;
    const timer = setTimeout(() => {
      runCommand('issues.textSearch', { text: needle })
        .then((issues) => setJira({ query: needle, issues: issues ?? [] }))
        .catch(() => setJira({ query: needle, issues: [] }));
    }, JIRA_DELAY);
    return () => clearTimeout(timer);
  }, [open, needle]);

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
    (filter === 'mine' && !!me && issue.assigneeId === me) ||
    (filter === 'open' && tabs.has(issue.key)) ||
    (filter === 'pinned' && !!tabs.get(issue.key)?.pinned);

  const rowOf = (issue: Issue, section: string): Row => {
    const tab = tabs.get(issue.key);
    const at = recentAt.get(issue.key);
    return {
      id: `${section}:${issue.key}`,
      key: issue.key,
      issueKey: issue.key,
      status: statusKind(issue.status),
      label: issue.summary,
      match: needle ? matchIn(issue.summary, needle) : undefined,
      epic: issue.epic && {
        name: issue.epic.summary || issue.epic.key,
        tone: epicTone(issue.epic.key),
      },
      mark: tab ? (tab.pinned ? 'pinned' : 'open') : undefined,
      meta: at ? formatAge(at, now) : undefined,
    };
  };

  const sections: QuickOpenSectionView[] = [];
  if (open && !needle) {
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
    if (KEY.test(needle) && !shown.has(needle.toUpperCase())) {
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
    sections.push(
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
    );
  }
  const visible = sections.filter((s) => s.rows.length > 0);
  const flat = visible.flatMap((s) => s.rows as Row[]);
  const active = flat.find((row) => row.id === activeId) ?? flat[0];

  useEffect(() => {
    if (active)
      document.getElementById(active.id)?.scrollIntoView({ block: 'nearest' });
  }, [active?.id]);

  const openRow = (row: Row, how: 'show' | 'background' | 'jira') => {
    close();
    if (how === 'jira') {
      void runCommand('issue.openInBrowser', { key: row.key });
    } else if (how === 'background') {
      void runCommand('tabs.open', { key: row.key, groupId });
    } else {
      void runCommand('issue.open', { key: row.key, groupId });
    }
  };

  const move = (step: 1 | -1) => {
    if (flat.length === 0) return;
    const index = active ? flat.indexOf(active) : -1;
    setActiveId(flat[Math.max(0, Math.min(flat.length - 1, index + step))].id);
  };

  const pinBinding = keymap['tabs.togglePin'];
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const mod = platform === 'macos' ? event.metaKey : event.ctrlKey;
    if (pinBinding && matchesBinding(pinBinding, event, platform)) {
      event.preventDefault();
      if (active) {
        void runCommand('tabs.setPinned', {
          key: active.key,
          pinned: !tabs.get(active.key)?.pinned,
        });
      }
      return;
    }
    if (event.key === 'ArrowDown' || (event.ctrlKey && event.key === 'n')) {
      event.preventDefault();
      move(1);
    } else if (
      event.key === 'ArrowUp' ||
      (event.ctrlKey && event.key === 'p')
    ) {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) {
        openRow(active, event.altKey ? 'jira' : mod ? 'background' : 'show');
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      event.preventDefault();
    }
  };

  if (!open) return null;

  const caps = (binding: string) => bindingKeys(binding, platform);
  const hints = [
    { keys: ['↑', '↓'], label: 'Move' },
    { keys: ['↵'], label: 'Open' },
    { keys: caps('Mod+Enter'), label: 'Background tab' },
    ...(pinBinding ? [{ keys: caps(pinBinding), label: 'Pin' }] : []),
    { keys: caps('Alt+Enter'), label: 'Open in Jira' },
  ];

  return (
    <QuickOpenPresenter
      query={query}
      filter={filter}
      listId={LIST_ID}
      sections={visible}
      activeId={active?.id}
      hints={hints}
      note={project ? `Type 2318 to jump to ${project}-2318` : undefined}
      placeholder={
        groupId
          ? `Open an issue in “${view.groups.find((g) => g.id === groupId)?.name ?? 'the group'}”…`
          : 'Go to issue…'
      }
      onQueryChange={(next) => {
        setQuery(next);
        setActiveId(undefined);
      }}
      onFilterChange={(next) => {
        setFilter(next);
        setActiveId(undefined);
      }}
      onKeyDown={onKeyDown}
      onHover={setActiveId}
      onRun={(id) => {
        const row = flat.find((candidate) => candidate.id === id);
        if (row) openRow(row, 'show');
      }}
      onDismiss={close}
    />
  );
}
