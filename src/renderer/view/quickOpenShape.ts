// ⌘P's rows and sections, and what its footer and field say.

import type { Issue, IssueSearchResult } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import { bindingKeys } from '../../shared/keymap';
import { isCompletingOperator } from '../../shared/palette';
import {
  numberJump,
  passesTabFilter,
  typedKeyJump,
  type TabFilter,
} from '../../shared/quick-open';
import type { IssueTab, TabGroup, TabsView } from '../../shared/tabs';
import { matchIn } from '../../shared/text-match';
import { epicView } from '../../shared/workflow';
import type { Platform } from '../../shared/window-frame';
import type {
  QuickOpenRowView,
  QuickOpenSectionView,
} from '../presenters/QuickOpenPresenter';
import { SEARCH_NOTE } from './issueSearchShape';
import { issueRowFields, operatorRows } from './paletteRows';
import {
  PERSON_PILLS,
  SCOPES,
  splitWords,
  type SearchPills,
} from './searchPills';

const MAX_RECENT = 8;
const MAX_MINE = 6;
const MAX_MATCHES = 12;

export interface QuickOpenRow extends QuickOpenRowView {
  /** The issue it opens; a lookup row opens a key Jira may not have. */
  key: string;
  /** A search operator's row: the query it completes to, staying open. */
  complete?: string;
  /** All search operators…: Settings › Search. */
  operators?: true;
  /** A pill it puts on (Look for … in Comments). */
  pill?: string;
}

export interface QuickOpenSection extends QuickOpenSectionView {
  rows: QuickOpenRow[];
}

/** What an issue's row says beyond the issue. */
export interface IssueRowContext {
  tabs: ReadonlyMap<string, IssueTab>;
  recentAt: ReadonlyMap<string, number>;
  /** What the summary is highlighted by. */
  words: string;
  now: number;
}

function issueRow(
  issue: Issue | IssueSearchResult,
  section: string,
  { tabs, recentAt, words, now }: IssueRowContext,
): QuickOpenRow {
  const tab = tabs.get(issue.key);
  const at = recentAt.get(issue.key);
  return {
    ...issueRowFields(issue),
    id: `${section}:${issue.key}`,
    key: issue.key,
    match: words ? matchIn(issue.summary, words) : undefined,
    epic: issue.epic && epicView(issue.epic),
    mark: tab ? (tab.pinned ? 'pinned' : 'open') : undefined,
    meta: at ? formatAge(at, now) : undefined,
  };
}

const jumpRow = (key: string): QuickOpenRow => ({
  id: `jump:${key}`,
  key,
  icon: 'search',
  label: `Go to ${key}`,
});

/** Nothing searched: the recently opened issues, then My work's open ones. */
export function browseSections(
  view: TabsView,
  assigned: readonly Issue[],
  context: IssueRowContext,
): QuickOpenSection[] {
  const recent = view.recent
    .map((r) => view.issues[r.key])
    .filter((issue): issue is Issue => !!issue)
    .slice(0, MAX_RECENT);
  const shown = new Set(recent.map((issue) => issue.key));
  const mine = assigned
    .filter((i) => i.status.category !== 'done' && !shown.has(i.key))
    .slice(0, MAX_MINE);
  return [
    {
      id: 'recent',
      title: 'Recent',
      rows: recent.map((issue) => issueRow(issue, 'recent', context)),
    },
    {
      id: 'mine',
      title: 'My work',
      rows: mine.map((issue) => issueRow(issue, 'mine', context)),
    },
  ];
}

/** Plain words: what they could be, as rows (the pills, by keyboard). */
function lookForRows(query: string, pills: SearchPills): QuickOpenRow[] {
  const words = splitWords(query).words;
  if (!words) return [];
  return [
    ...(pills.scope ? [] : SCOPES).map((scope): QuickOpenRow => ({
      id: `where:${scope.id}`,
      key: '',
      icon: 'filter',
      label: `“${words}” in ${scope.label.toLowerCase()}`,
      pill: `scope:${scope.id}`,
    })),
    ...PERSON_PILLS.filter((pill) => !pills.people[pill.id]).map(
      (pill): QuickOpenRow => ({
        id: `where:${pill.id}`,
        key: '',
        icon: 'person',
        label: `${pill.title} “${words}”`,
        pill: `person:${pill.id}`,
      }),
    ),
  ];
}

export interface SearchSectionsInput {
  query: string;
  needle: string;
  /** Operators are in what's searched, the pills' too. */
  operators: boolean;
  pills: SearchPills;
  filter: TabFilter;
  /** The project a bare number belongs to. */
  project: string | undefined;
  view: TabsView;
  found: readonly IssueSearchResult[] | undefined;
  /** Jira's matches, for the query it was asked. */
  jira: { query: string; issues: Issue[] } | undefined;
  /** In the spotlight, which can't show Settings. */
  standalone: boolean;
}

/** Searching: what it jumps to, the matches, Jira's, and what to do next. */
export function searchSections(
  input: SearchSectionsInput,
  context: IssueRowContext,
): QuickOpenSection[] {
  const { query, needle, operators, filter, project, view, found, jira } =
    input;
  const passes = (issue: Issue) =>
    passesTabFilter(filter, context.tabs.get(issue.key));

  const top: QuickOpenRow[] = [];
  const jump = numberJump<Issue>(needle, project, view.issues, found);
  if (jump) {
    top.push(
      'issue' in jump
        ? issueRow(jump.issue, 'jump', context)
        : jumpRow(jump.key),
    );
  }
  const jumped = new Set(top.map((row) => row.key));
  const matches = (found ?? [])
    .filter((issue) => !jumped.has(issue.key) && passes(issue))
    .slice(0, MAX_MATCHES);
  const shown = new Set([...jumped, ...matches.map((issue) => issue.key)]);
  const typedKey = typedKeyJump(needle, shown);
  if (typedKey) {
    top.push(jumpRow(typedKey));
    shown.add(typedKey);
  }
  const remote =
    jira?.query === needle
      ? jira.issues.filter((issue) => !shown.has(issue.key) && passes(issue))
      : [];
  // The operator or value being typed, completed in place, as in ⌘K.
  // Settings opens in the main window, out of the spotlight's sight.
  const operatorSection: QuickOpenSection = {
    id: 'operators',
    title: 'Search operators',
    rows: operatorRows(query, operators, !input.standalone).map(
      ({ complete, ...row }): QuickOpenRow => ({
        ...row,
        key: '',
        ...(complete === undefined ? { operators: true } : { complete }),
      }),
    ),
  };
  const completing = isCompletingOperator(query);
  return [
    ...(completing ? [operatorSection] : []),
    { id: 'jump', title: 'Go to', rows: top },
    {
      id: 'best',
      title: 'Best matches',
      rows: matches.map((issue) => issueRow(issue, 'best', context)),
    },
    {
      id: 'jira',
      title: 'In Jira',
      rows: remote.map((issue) => issueRow(issue, 'jira', context)),
    },
    ...(completing ? [] : [operatorSection]),
    { id: 'where', title: 'Look for', rows: lookForRows(query, input.pills) },
  ];
}

/** The key bar: the pills' keys while in them, else the rows'. */
export function quickOpenHints(
  inPills: boolean,
  bindings: { tab?: string; pin?: string; browser?: string },
  platform: Platform,
) {
  if (inPills) {
    return [
      { keys: ['←', '→'], label: 'Move' },
      { keys: ['↵'], label: 'Toggle' },
      { keys: ['⌫'], label: 'Remove' },
      { keys: ['↓'], label: 'Results' },
    ];
  }
  const hint = (binding: string | undefined, label: string) =>
    binding ? [{ keys: bindingKeys(binding, platform), label }] : [];
  return [
    { keys: ['↑', '↓'], label: 'Move' },
    { keys: ['↵'], label: 'Open' },
    { keys: ['⇥'], label: 'Filters' },
    ...hint(bindings.tab, 'Background tab'),
    ...hint(bindings.pin, 'Pin'),
    ...hint(bindings.browser, 'Open in browser'),
  ];
}

/** The key bar's tip: operators while searching, else the number jump. */
export function quickOpenNote(needle: string, project: string | undefined) {
  if (needle) return SEARCH_NOTE;
  return project ? `Type 2318 to jump to ${project}-2318` : undefined;
}

export function quickOpenPlaceholder(
  groupId: string | undefined,
  groups: readonly TabGroup[],
) {
  if (!groupId) return 'Go to issue…';
  const name = groups.find((group) => group.id === groupId)?.name;
  return `Open an issue in “${name ?? 'the group'}”…`;
}
