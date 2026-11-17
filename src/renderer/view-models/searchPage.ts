// The Search page's rows (docs/ui-structure.md › Search): one section per
// kind (issues by words, then those related by meaning), each a group of the shared virtual tree, its rows drawn by the
// presenters the rest of the app uses (an issue is IssueRowPresenter).

import type { CommandId, CommandParams } from '../../shared/commands';
import type {
  ExcerptRun,
  Issue,
  IssueSearchResult,
} from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import { queryPills, searchFreeText } from '../../shared/issue-search';
import { pillNames } from './searchPills';
import type { SearchHit, SourceRef } from '../../shared/knowledge/api';
import {
  kindsOfChip,
  markWords,
  SEARCH_SECTION_TITLES,
  type CommentSearchHit,
  type DecisionSearchMatch,
  type DocSearchMatch,
  type SearchChip,
  type SearchFound,
  type SearchKind,
} from '../../shared/search-page';
import type { IconName } from '../primitives';
import { toViewItem, type IssueViewItem } from './issueRow';
import { matchExcerpt } from './issueSearchMatch';
import { markedRuns, sourceIcon } from './knowledge';

/** What opening a row runs: here, or in a new tab. */
export interface SearchCall<K extends CommandId = CommandId> {
  id: K;
  params: CommandParams<K>;
}

const call = <K extends CommandId>(
  id: K,
  params: CommandParams<K>,
): SearchCall => ({ id, params }) as SearchCall;

/** Where a row leads: an issue (at a comment), a commit, a file, a page. */
export type SearchTarget =
  | { kind: 'issue'; key: string; commentId?: string }
  | { kind: 'commit'; repo: string; sha: string }
  | { kind: 'file'; repo: string; path: string }
  | { kind: 'url'; url: string }
  | { kind: 'none' };

/** A found comment, commit, doc or decision as its row draws it. */
export interface SearchHitView {
  /** Its row's test id's kind: `comment`, `commit`, `doc`, `decision`. */
  kind:
    | 'comment'
    | 'description'
    | 'commit'
    | 'code'
    | 'file'
    | 'doc'
    | 'decision';
  icon: IconName;
  /** What it's on: an issue's key, a commit's source, a doc's title. */
  lead: string;
  /** Its line, the words marked. */
  runs: ExcerptRun[];
  /** Under it: who and when, where. */
  detail: string;
  /** At the end: its age. */
  meta: string;
}

export type SearchRow =
  | {
      kind: 'section';
      section: SearchKind | 'recent';
      title: string;
      count: number;
    }
  | {
      kind: 'issue';
      issue: IssueViewItem;
      /** Where else it matched, under the row. */
      match?: { label: string; runs: ExcerptRun[] };
      /** Found by Search Jira, not among the stored matches. */
      remote: boolean;
    }
  | { kind: 'hit'; id: string; hit: SearchHitView; target: SearchTarget }
  | { kind: 'jira'; label: string; detail: string; running: boolean }
  /**
   * A recent search, on the empty page: opening it searches again. Its
   * words, its pills' names after them (`summary:lead` reads `lead`,
   * Summary).
   */
  | { kind: 'recent'; query: string; label: string; detail: string }
  /** Under the recent searches: forgets them. */
  | { kind: 'clearHistory' };

export interface SearchNode {
  key: string;
  item: SearchRow;
  children?: SearchNode[];
}

/** Search Jira's state for the query shown. */
export interface JiraSearchState {
  /** The query it ran for. */
  query: string;
  status: 'running' | 'done' | 'failed';
  /** The issues it found, in Jira's order (stored, from the `searched` list). */
  issues: Issue[];
  error?: string;
}

/** The Search Jira row's words. */
export function jiraRow(
  query: string,
  jira: JiraSearchState | undefined,
): Extract<SearchRow, { kind: 'jira' }> {
  const words = query.trim();
  const ran = jira?.query === words ? jira : undefined;
  // What Jira searches: the words, without the operators it can't take.
  const text = searchFreeText(words);
  if (ran?.status === 'running') {
    return {
      kind: 'jira',
      label: `Searching Jira for “${text}”…`,
      detail: '',
      running: true,
    };
  }
  return {
    kind: 'jira',
    label: `Search Jira for “${text}”`,
    detail: jiraDetail(ran),
    running: false,
  };
}

/** What Search Jira did last for this query, or what it would do. */
function jiraDetail(ran: JiraSearchState | undefined): string {
  if (ran?.status === 'failed') return ran.error ?? 'Jira didn’t answer.';
  if (ran?.status !== 'done') return 'Issues not stored here';
  return ran.issues.length
    ? `Found ${ran.issues.length} in Jira`
    : 'Jira found nothing more';
}

/** A row's words for type-to-find. */
export function searchRowLabel(row: SearchRow): string {
  switch (row.kind) {
    case 'section':
      return row.title;
    case 'issue':
      return row.issue.title;
    case 'hit':
      return row.hit.lead;
    case 'jira':
      return row.label;
    case 'recent':
      return row.label;
    case 'clearHistory':
      return 'Clear History';
  }
}

/** A found comment, commit, doc or decision as the preview panel draws it. */
export function searchPreview(row: Extract<SearchRow, { kind: 'hit' }>) {
  const { hit } = row;
  return {
    title: hit.lead,
    runs: hit.runs,
    facts: [
      { label: 'Where', value: hit.detail },
      { label: 'When', value: hit.meta },
    ],
    open: openCall(row, 'here'),
  };
}

const dayOf = (at: number) =>
  new Date(at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

function commentView(hit: CommentSearchHit, now: number): SearchHitView {
  const who = hit.author?.name;
  return {
    kind: hit.place,
    icon: hit.place === 'comment' ? 'comment' : 'file',
    lead: hit.issue.key,
    runs:
      who && hit.place === 'comment'
        ? [{ text: `${who}: ` }, ...hit.line]
        : hit.line,
    detail: `${hit.place === 'comment' ? 'Comment' : 'Description'} · ${hit.issue.summary}`,
    meta: formatAge(hit.at, now),
  };
}

function targetOf(source: SourceRef): SearchTarget {
  if (source.repo && source.sha)
    return { kind: 'commit', repo: source.repo, sha: source.sha };
  if (source.repo && source.path)
    return { kind: 'file', repo: source.repo, path: source.path };
  if (source.url && /^https?:/.test(source.url))
    return { kind: 'url', url: source.url };
  if (source.issueKey)
    return { kind: 'issue', key: source.issueKey, commentId: source.commentId };
  return { kind: 'none' };
}

function codeView(hit: SearchHit, now: number): SearchHitView {
  return {
    kind: hit.kind === 'commit' ? 'commit' : 'code',
    icon: sourceIcon(hit.source),
    lead: hit.source.label,
    runs: markedRuns(hit.quote, hit.highlight),
    detail: [
      hit.kind === 'commit' ? 'Commit message' : 'Code comment',
      hit.issue ? `${hit.issue.key} ${hit.issue.summary}` : null,
    ]
      .filter(Boolean)
      .join(' · '),
    meta: formatAge(hit.at, now),
  };
}

function docView(doc: DocSearchMatch, now: number): SearchHitView {
  return {
    kind: 'doc',
    icon: 'file',
    lead:
      doc.section && doc.section !== doc.title
        ? `${doc.title} › ${doc.section}`
        : doc.title,
    runs: doc.line,
    detail: `Doc · fetched ${dayOf(doc.at)}`,
    meta: formatAge(doc.at, now),
  };
}

function decisionView(found: DecisionSearchMatch, now: number): SearchHitView {
  const { decision } = found;
  return {
    kind: 'decision',
    icon: 'check',
    lead: 'Decision',
    runs: found.line,
    detail: [
      decision.epicKey,
      dayOf(decision.decidedAt),
      decision.decidedBy?.name,
    ]
      .filter(Boolean)
      .join(' · '),
    meta: formatAge(decision.decidedAt, now),
  };
}

/** What the page has found, and what Search Jira added. */
export interface SearchPageInput {
  query: string;
  chip: SearchChip;
  found: SearchFound & { issues: readonly IssueSearchResult[] };
  jira?: JiraSearchState;
  /** Recent searches, newest first: the empty page's rows. */
  recent?: readonly string[];
  now: number;
}

/**
 * The page's sections, in its order, those the chip shows: each kind's
 * group with its rows; a kind that found nothing is left out. Search Jira
 * is the list's last row, after every section; the issues it finds join
 * Issues after the stored matches, each once.
 */
export function searchNodes({
  query,
  chip,
  found,
  jira,
  recent = [],
  now,
}: SearchPageInput): SearchNode[] {
  const words = query.trim();
  if (!words) return recentNodes(recent);
  const nodes: SearchNode[] = [];
  const section = (kind: SearchKind, children: SearchNode[], count: number) =>
    nodes.push({
      key: `section:${kind}`,
      item: {
        kind: 'section',
        section: kind,
        title: SEARCH_SECTION_TITLES[kind],
        count,
      },
      children,
    });
  for (const kind of kindsOfChip(chip)) {
    if (kind === 'issues') {
      const stored = new Set(found.issues.map((issue) => issue.key));
      const remote =
        jira?.query === words
          ? jira.issues.filter((issue) => !stored.has(issue.key))
          : [];
      const rows: SearchNode[] = [
        ...found.issues.map((issue) => ({
          key: issue.key,
          item: {
            kind: 'issue' as const,
            issue: toViewItem(issue, now),
            match: matchExcerpt(issue),
            remote: false,
          },
        })),
        ...remote.map((issue) => ({
          key: issue.key,
          item: {
            kind: 'issue' as const,
            issue: toViewItem(issue, now),
            match: {
              label: 'From Jira',
              runs: markWords(issue.summary, []),
            },
            remote: true,
          },
        })),
      ];
      if (rows.length) section('issues', rows, rows.length);
    }
    if (kind === 'related' && found.related.length) {
      section(
        'related',
        found.related.map(({ issue }) => ({
          key: `related:${issue.key}`,
          item: {
            kind: 'issue' as const,
            issue: toViewItem(issue, now),
            remote: false,
          },
        })),
        found.related.length,
      );
    }
    if (kind === 'comments' && found.comments.length) {
      section(
        'comments',
        found.comments.map((hit) => ({
          key: `hit:${hit.id}`,
          item: {
            kind: 'hit',
            id: hit.id,
            hit: commentView(hit, now),
            target: {
              kind: 'issue',
              key: hit.issue.key,
              commentId: hit.commentId,
            },
          },
        })),
        found.comments.length,
      );
    }
    const { code, docs } = found;
    if (kind === 'code' && code.hits.length + code.files.length) {
      section(
        'code',
        [
          ...code.files.map((file) => ({
            key: `hit:file:${file.repo}|${file.path}`,
            item: {
              kind: 'hit' as const,
              id: `file:${file.repo}|${file.path}`,
              hit: {
                kind: 'file' as const,
                icon: 'file' as const,
                lead: file.repo,
                runs: markWords(file.path, words.split(/\s+/)),
                detail: `File · ${file.commits} commits`,
                meta: formatAge(file.lastAt, now),
              },
              target: {
                kind: 'file' as const,
                repo: file.repo,
                path: file.path,
              },
            },
          })),
          ...code.hits.map((hit) => ({
            key: `hit:${hit.id}`,
            item: {
              kind: 'hit' as const,
              id: hit.id,
              hit: codeView(hit, now),
              target: targetOf(hit.source),
            },
          })),
        ],
        code.hits.length + code.files.length,
      );
    }
    if (kind === 'docs' && docs.docs.length + docs.decisions.length) {
      section(
        'docs',
        [
          ...docs.docs.map((doc) => ({
            key: `hit:doc:${doc.docId}`,
            item: {
              kind: 'hit' as const,
              id: `doc:${doc.docId}`,
              hit: docView(doc, now),
              target: { kind: 'url' as const, url: doc.docId },
            },
          })),
          ...docs.decisions.map((found) => ({
            key: `hit:decision:${found.decision.id}`,
            item: {
              kind: 'hit' as const,
              id: `decision:${found.decision.id}`,
              hit: decisionView(found, now),
              target: {
                kind: 'issue' as const,
                key: found.decision.source?.issueKey ?? found.decision.epicKey,
              },
            },
          })),
        ],
        docs.docs.length + docs.decisions.length,
      );
    }
  }
  // Last, after every section: Jira's own text search for issues not
  // stored here (their rows join Issues). Only words reach Jira: pills
  // alone have nothing to send.
  if (kindsOfChip(chip).includes('issues') && searchFreeText(words))
    nodes.push({ key: 'jira', item: jiraRow(words, jira) });
  return nodes;
}

/** A recent search's row: its words, its pills named after them. */
function recentRow(query: string): Extract<SearchRow, { kind: 'recent' }> {
  const { text, pills } = queryPills(query);
  const names = pillNames(pills).join(' · ');
  return {
    kind: 'recent',
    query,
    label: text || names,
    detail: text ? names : '',
  };
}

/** The empty page: its recent searches, then Clear History; none, nothing. */
function recentNodes(recent: readonly string[]): SearchNode[] {
  if (recent.length === 0) return [];
  return [
    {
      key: 'section:recent',
      item: {
        kind: 'section',
        section: 'recent',
        title: 'Recent searches',
        count: recent.length,
      },
      children: [
        ...recent.map((query) => ({
          key: `recent:${query}`,
          item: recentRow(query),
        })),
        { key: 'clear-history', item: { kind: 'clearHistory' as const } },
      ],
    },
  ];
}

/** The rows a list shows, in order: each section, then its rows. */
export const searchRows = (nodes: readonly SearchNode[]) =>
  nodes.flatMap((node) => [node, ...(node.children ?? [])]);

/**
 * What opening a row runs: here (↵, a click) or in a new tab (⌘↵). An
 * issue, or what a comment or decision is on, opens as a page; a commit,
 * file or doc where it lives, the same either way.
 */
export function openCall(
  row: SearchRow,
  how: 'here' | 'tab',
): SearchCall | null {
  if (row.kind === 'issue') {
    return how === 'tab'
      ? call('tabs.open', { key: row.issue.issueKey })
      : call('issue.open', { key: row.issue.issueKey });
  }
  if (row.kind === 'jira') return call('search.searchJiraShown', undefined);
  if (row.kind === 'recent') return call('search.open', { query: row.query });
  if (row.kind === 'clearHistory')
    return call('search.clearHistory', undefined);
  if (row.kind !== 'hit') return null;
  const { target } = row;
  switch (target.kind) {
    case 'issue':
      return how === 'tab'
        ? call('tabs.open', { key: target.key })
        : call('issue.open', { key: target.key });
    case 'commit':
      return call('activity.openCommit', {
        repo: target.repo,
        sha: target.sha,
      });
    case 'file':
      return call('knowledge.openFile', {
        repo: target.repo,
        path: target.path,
      });
    case 'url':
      return call('app.openExternal', { url: target.url });
    default:
      return null;
  }
}

/** The issue a row is about, for the preview's issue pane and menus. */
/**
 * A found comment or description shows as its issue, not a result: at the
 * comment, with the words its row marks marked there too. Null for others.
 */
/** The Search preview has something to show for this row (not a heading). */
export const previewable = (
  row: SearchRow | null,
): row is Extract<SearchRow, { kind: 'issue' | 'hit' }> =>
  row?.kind === 'issue' || row?.kind === 'hit';

export function issueHitOf(row: SearchRow | undefined): {
  comment?: string;
  words: string[];
} | null {
  if (row?.kind !== 'hit' || row.target.kind !== 'issue') return null;
  if (row.hit.kind !== 'comment' && row.hit.kind !== 'description') return null;
  const words = [
    ...new Set(row.hit.runs.filter((run) => run.hit).map((run) => run.text)),
  ];
  return { comment: row.target.commentId, words };
}

export function rowIssue(row: SearchRow | undefined): string | null {
  if (row?.kind === 'issue') return row.issue.issueKey;
  if (row?.kind === 'hit' && row.target.kind === 'issue') return row.target.key;
  return null;
}
