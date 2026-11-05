// Product knowledge as the window draws it (docs/plans/product-knowledge.md):
// an issue's (or an epic's) Code section, ⌘K's commits and docs, and
// indexing in the title bar's sync list. Every row says where it comes from.

import { counted, formatDayMonth } from '../../shared/format';
import type {
  CodeIssues,
  CommitRef,
  IssueCode,
  IssueRef,
  KnowledgeStatus,
  RelatedIssue,
  ReleaseRef,
  SearchHit,
  SourceRef,
} from '../../shared/knowledge/api';
import type { IconName, RailReason } from '../primitives';
import type { DevRowView, RelatedView } from '../presenters/IssueRailPresenter';
import { relatedView } from './issueRow';

/** `Sep 18`: a day, from a date or a time. */
const dayOf = (date: string | number) =>
  formatDayMonth(typeof date === 'number' ? date : new Date(`${date}T12:00`));

/** A source's mark: an issue, a comment, a commit, a doc, a release. */
export function sourceIcon(source: SourceRef): IconName {
  switch (source.kind) {
    case 'issue':
      return 'type-story';
    case 'comment':
      return 'comment';
    case 'commit':
      return 'commit';
    case 'doc':
      return 'file';
    case 'release':
      return 'release';
  }
}

// ── An issue's Code section ─────────────────────────────────────────

/** A row of the Code section: a group's title, or one of its items. */
export type IssueCodeRow =
  | { kind: 'group'; key: string; title: string; count: number }
  | { kind: 'commit'; key: string; commit: CommitRef; view: DevRowView }
  | { kind: 'related'; key: string; related: RelatedIssue; view: RelatedView };

/** `a1b2c3d`. */
export const shortSha = (sha: string) => sha.slice(0, 7);

/** A commit as a row: its subject; its sha, repository and release. */
export function commitView(commit: CommitRef): DevRowView {
  return {
    id: `${commit.repo}@${commit.sha}`,
    kind: 'commits',
    label: commit.subject,
    meta: [
      shortSha(commit.sha),
      commit.repo,
      commit.release ? releaseLabel(commit.release) : dayOf(commit.at),
    ].join(' · '),
    ...(!commit.merged && {
      pill: { tone: 'muted' as const, label: 'Not merged' },
    }),
  };
}

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/**
 * A file's (or folder's) menu, in a sentence over its rows: what it is,
 * what changed it, and what picking a row does.
 */
export function fileHistorySummary(history: CodeIssues): string {
  const { path, repo, commits, issues } = history;
  const name = path.endsWith('/')
    ? `The folder ${path}`
    : `${baseName(path)} (${path})`;
  const where = repo ? ` in ${repo}` : '';
  if (!commits.length)
    return `${name}${where}: no commit Relay read changed it.`;
  const named = issues.length
    ? `, naming ${counted(issues.length, 'issue')}`
    : ', none naming an issue';
  return `${name}${where} was changed by ${counted(commits.length, 'commit')}${named}. Pick an issue to open it, or a commit to see it on the repository’s site.`;
}

/** `2.3.0 · Aug 4`, `2.4.0 · planned`. */
export const releaseLabel = (release: ReleaseRef) =>
  release.released
    ? `${release.name}${release.date ? ` · ${dayOf(release.date)}` : ''}`
    : `${release.name} · planned`;

/** An issue a link names, as rail rows draw issues. */
export const issueRefView = (issue: IssueRef): RelatedView =>
  relatedView({
    key: issue.key,
    summary: issue.summary,
    type: issue.type,
    status: { id: issue.status, name: issue.status, category: issue.category },
  });

/**
 * Why an issue is related, each with its icon: this issue mentions it
 * (`Mentioned here`, ↗), it mentions this one (`Mentions this`, ↙), both
 * (`Mention each other`, ⇄), and the files their commits share.
 */
export function relatedReasons(related: RelatedIssue): RailReason[] {
  const out: RailReason[] = [];
  const names = related.why.includes('names');
  const namedBy = related.why.includes('named-by');
  if (names && namedBy)
    out.push({
      id: 'mutual',
      icon: 'arrow-left-right',
      label: 'Mention each other',
    });
  else if (names)
    out.push({ id: 'names', icon: 'arrow-up-right', label: 'Mentioned here' });
  else if (namedBy)
    out.push({
      id: 'named-by',
      icon: 'arrow-down-left',
      label: 'Mentions this',
    });
  if (related.why.includes('files'))
    out.push({
      id: 'files',
      icon: 'file',
      label: `${counted(related.files, 'shared file')}`,
    });
  return out;
}

/**
 * The Code section's rows: its Commits (each with its release), then the
 * issues Related by code, each a group with its items.
 */
export function issueCodeRows(code: IssueCode): IssueCodeRow[] {
  const rows: IssueCodeRow[] = [];
  const group = (title: string, count: number) =>
    rows.push({ kind: 'group', key: `group:${title}`, title, count });
  if (code.commits.length) {
    group('Commits', code.commits.length);
    for (const commit of code.commits)
      rows.push({
        kind: 'commit',
        key: `commit:${commit.repo}@${commit.sha}`,
        commit,
        view: commitView(commit),
      });
  }
  if (code.related.length) {
    group('Related by code', code.related.length);
    for (const related of code.related)
      rows.push({
        kind: 'related',
        key: `related:${related.issue.key}`,
        related,
        view: {
          ...issueRefView(related.issue),
          reasons: relatedReasons(related),
        },
      });
  }
  return rows;
}

/** What the Code section says under its rows: where commits were looked for. */
export function issueCodeHint(code: IssueCode, key: string): string {
  const named = code.children
    ? `${key} or one of its ${counted(code.children, 'issue')}`
    : key;
  return `Commits whose message names ${named}, in ${code.repos.join(', ')}.`;
}

// ── Search ───────────────────────────────────────────────────────────

/** Text in runs, the matched ones marked: a quote's highlights. */
export interface TextRun {
  text: string;
  hit: boolean;
}

/** `text` cut at `ranges` ([start, end) pairs, any order, may overlap). */
export function markedRuns(
  text: string,
  ranges: readonly (readonly [number, number])[],
): TextRun[] {
  const sorted = ranges
    .map(([start, end]) => [Math.max(0, start), Math.min(text.length, end)])
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  const runs: TextRun[] = [];
  let at = 0;
  for (const [start, end] of sorted) {
    if (end <= at) continue;
    const from = Math.max(start, at);
    if (from > at) runs.push({ text: text.slice(at, from), hit: false });
    runs.push({ text: text.slice(from, end), hit: true });
    at = end;
  }
  if (at < text.length) runs.push({ text: text.slice(at), hit: false });
  return runs;
}

/** A search hit as its row draws it. */
export interface SearchHitView {
  id: string;
  runs: TextRun[];
  sourceIcon: IconName;
  sourceLabel: string;
  /** Its issue's summary and status, else its day. */
  meta: string;
}

export function searchHitView(hit: SearchHit): SearchHitView {
  return {
    id: hit.id,
    runs: markedRuns(hit.quote, hit.highlight),
    sourceIcon: sourceIcon(hit.source),
    sourceLabel: hit.source.label,
    meta: [
      hit.issue ? `${hit.issue.summary} · ${hit.issue.status}` : null,
      dayOf(hit.at),
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

// ── Status ───────────────────────────────────────────────────────────

/** Product knowledge's row in the title bar's sync list, while it runs. */
export function knowledgeSyncStep(
  status: KnowledgeStatus,
): { label: string; state: 'running'; count: string } | null {
  if (status.phase === 'idle' || status.phase === 'error') return null;
  return {
    label: status.label ?? 'Product knowledge',
    state: 'running',
    count: progressOf(status, ''),
  };
}

/** `1,500 of 9,000` after `lead`, or nothing while the total isn't known. */
function progressOf(status: KnowledgeStatus, lead: string): string {
  return status.total > 0
    ? `${lead}${status.done.toLocaleString()} of ${status.total.toLocaleString()}`
    : '';
}
