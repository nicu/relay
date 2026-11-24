// The Search page (docs/plans/shell-redesign.md › 5, docs/ui-structure.md ›
// Search): its page ids, its kinds and chips, and the pure parts of its
// reads, so main, the read worker, MCP and the renderer find and rank alike.
// Issues are `searchIssues`; comments and descriptions `searchComments`;
// decisions `searchDecisions`.

import type { ExcerptRun, Issue, Person } from './data/models';
import type { Decision } from './decisions';
import { parseSearch, pillQuery, queryPills, termText } from './issue-search';
import { passesTabFilter, type TabFilter } from './quick-open';
import type { IssueTab } from './tabs';

/** The Search page with nothing searched. */
export const SEARCH_PAGE = 'search';
const SEARCH_PREFIX = 'search:';

/** The page searching `query` (`search:diagram`), or the empty page. */
export const searchPage = (query = '') => {
  const typed = query.trim();
  return typed ? SEARCH_PREFIX + typed : SEARCH_PAGE;
};

/** What a page id searches: '' for the empty page, null for another page. */
export function searchQueryOfPage(page: string): string | null {
  if (page === SEARCH_PAGE) return '';
  return page.startsWith(SEARCH_PREFIX)
    ? page.slice(SEARCH_PREFIX.length)
    : null;
}

/** Most recent searches the empty page lists. */
export const RECENT_SEARCHES = 8;

/**
 * The queries searched last, newest first, each once: the search pages
 * among Recently viewed's (`tabs` store), where a search is kept once its
 * query is the page's (↵, or opening what it found).
 */
export function recentSearches(
  recent: readonly { page: string }[],
  limit = RECENT_SEARCHES,
): string[] {
  const out: string[] = [];
  for (const { page } of recent) {
    if (out.length >= limit) break;
    const query = searchQueryOfPage(page);
    if (query && !out.includes(query)) out.push(query);
  }
  return out;
}

/** A search page with a query: what Clear History forgets. */
export const isSearchedPage = (page: string) => !!searchQueryOfPage(page);

/** A tab's or Recently viewed's name for a search page (`Search: diagram`). */
export const searchPageLabel = (query: string) =>
  query.trim() ? `Search: ${query.trim()}` : 'Search';

/** What the page finds, one section each. */
export type SearchKind = 'issues' | 'comments' | 'decisions';
/** A chip under the field: every kind, or one. */
export type SearchChip = 'all' | SearchKind;

export const SEARCH_KINDS: readonly SearchKind[] = [
  'issues',
  'comments',
  'decisions',
];

export const SEARCH_CHIPS: readonly { id: SearchChip; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'issues', label: 'Issues' },
  { id: 'comments', label: 'Comments' },
  { id: 'decisions', label: 'Decisions' },
];

/** Each section's heading. */
export const SEARCH_SECTION_TITLES: Record<SearchKind, string> = {
  issues: 'Issues',
  comments: 'Comments and descriptions',
  decisions: 'Decisions',
};

// ── Words and marks ─────────────────────────────────────────────────

const HAS_TEXT = /[\p{L}\p{N}]/u;

/**
 * The words a query looks for, lower case, each once: its plain words and
 * quoted phrases (a phrase is one needle), never its operators or what it
 * negates.
 */
export function searchWords(query: string): string[] {
  const words = parseSearch(query).terms.flatMap((term) =>
    term.kind === 'text' && !term.negated && HAS_TEXT.test(term.text)
      ? term.phrase
        ? [term.text.toLowerCase()]
        : term.text.toLowerCase().split(/\s+/)
      : [],
  );
  return [...new Set(words.filter(Boolean))];
}

/**
 * What a word matches in text: itself, and its stem without a plural's
 * `s` (`diagrams` finds `diagram`), as search's stemming would.
 */
export const needleOf = (word: string) =>
  word.length > 3 && word.endsWith('s') && !word.endsWith('ss')
    ? word.slice(0, -1)
    : word;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every place a word of `words` is in `text`, marked; one run when none is. */
export function markWords(
  text: string,
  words: readonly string[],
): ExcerptRun[] {
  const needles = [...new Set(words.map(needleOf).filter(Boolean))]
    // The longest first, so `price list` wins over `price`.
    .sort((a, b) => b.length - a.length)
    .map(escaped);
  if (!text) return [];
  if (needles.length === 0) return [{ text }];
  return text
    .split(new RegExp(`(${needles.join('|')})`, 'gi'))
    .flatMap((piece, index) =>
      piece ? [index % 2 ? { text: piece, hit: true } : { text: piece }] : [],
    );
}

/** How many of `words` a text holds (each counted once). */
export function wordsIn(text: string, words: readonly string[]): number {
  const lower = text.toLowerCase();
  return words.filter((word) => lower.includes(needleOf(word))).length;
}

/** Words around the first match, at most this many. */
const LINE_WORDS = 18;

/**
 * The line of `text` holding the most of `words` (a paragraph or a
 * sentence), cut to a few words around its first match and marked; null
 * when no line holds any. `score` is how many words it holds.
 */
export function matchLine(
  text: string,
  words: readonly string[],
): { line: ExcerptRun[]; score: number } | null {
  if (words.length === 0) return null;
  let best: { line: string; score: number } | null = null;
  for (const line of text.split(/\n+|(?<=[.!?])\s+/)) {
    // As read, not as written: no Markdown list marks or quote bars.
    const flat = line
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:[-*+>]|\d+\.)\s+/, '');
    if (!flat) continue;
    const score = wordsIn(flat, words);
    if (score > (best?.score ?? 0)) best = { line: flat, score };
  }
  if (!best) return null;
  return {
    line: markWords(around(best.line, words), words),
    score: best.score,
  };
}

/** `line` cut to LINE_WORDS words around the first word of `words` in it. */
function around(line: string, words: readonly string[]): string {
  const parts = [...line.matchAll(/\S+/g)];
  if (parts.length <= LINE_WORDS) return line;
  const lower = line.toLowerCase();
  const at = Math.min(
    ...words
      .map((word) => lower.indexOf(needleOf(word)))
      .filter((index) => index >= 0),
  );
  const hit = Math.max(
    0,
    parts.findIndex((part) => part.index + part[0].length > at),
  );
  const from = Math.max(0, Math.min(hit - 5, parts.length - LINE_WORDS));
  const to = from + LINE_WORDS;
  const last = parts[to - 1];
  const cut = line.slice(parts[from].index, last.index + last[0].length);
  return `${from > 0 ? '…' : ''}${cut}${to < parts.length ? '…' : ''}`;
}

// ── Ranking ─────────────────────────────────────────────────────────

/** What ranking reads of a found thing: how many words it holds, and when. */
export interface Ranked {
  score: number;
  at: number;
}

/**
 * The search page's order for one kind: the most of the words first, then
 * the newest; ties keep the order they came in (the index's own rank).
 */
export function rankFound<T extends Ranked>(found: readonly T[]): T[] {
  return found
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        b.item.score - a.item.score ||
        b.item.at - a.item.at ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}

// ── Comments and descriptions (`searchComments`) ────────────────────

/** A comment or a description holding the words, with its issue. */
export interface CommentSearchHit extends Ranked {
  /** `comment:<id>` or `description:<key>`: the row's key. */
  id: string;
  issue: Issue;
  place: 'comment' | 'description';
  /** The comment's id; none for a description. */
  commentId?: string;
  /** Who wrote the comment. */
  author?: Person;
  /** The line holding the most of the words, marked. */
  line: ExcerptRun[];
}

/** One stored comment, as `searchComments` reads it. */
export interface StoredComment {
  id: string;
  issueKey: string;
  author?: Person;
  body: string;
  createdAt: number;
}

/**
 * The queries that find the issues whose comments, or descriptions, hold
 * the words: the plain words scoped there (`comment:sync comment:diagram`),
 * the operators kept as typed (`project:ONE is:open`). Null when nothing
 * is looked for in their text.
 */
export function commentQueries(
  query: string,
): { comments: string; descriptions: string } | null {
  const { terms } = parseSearch(query);
  const words = terms.some(
    (term) => term.kind === 'text' && !term.negated && HAS_TEXT.test(term.text),
  );
  if (!words) return null;
  const scoped = (scope: 'comment' | 'description') =>
    terms.map((term) => termText(term, scope)).join(' ');
  return { comments: scoped('comment'), descriptions: scoped('description') };
}

/** Where Comments and descriptions looks: both, or one a scope pill picks. */
export type CommentPlace = 'comment' | 'description';

/**
 * A query for Comments and descriptions, a scope pill's `comment:` or
 * `description:` read as where to look (the words plain again), `summary:`
 * as nowhere: the pills only narrow what the section holds.
 */
export function commentScope(query: string): {
  query: string;
  places: CommentPlace[];
} {
  const { text, pills } = queryPills(query);
  if (!pills.scope) return { query, places: ['comment', 'description'] };
  return {
    query: pillQuery(text, { ...pills, scope: undefined }),
    places: pills.scope === 'summary' ? [] : [pills.scope],
  };
}

/**
 * The comments and descriptions of the found issues that hold the words,
 * each with its line; best first (`rankFound`), at most `limit`.
 */
export function commentHits(
  query: string,
  found: {
    issues: ReadonlyMap<string, Issue>;
    comments: readonly StoredComment[];
    descriptions: readonly { key: string; text: string; at: number }[];
  },
  limit: number,
): CommentSearchHit[] {
  const words = searchWords(query);
  const hits: CommentSearchHit[] = [];
  for (const comment of found.comments) {
    const issue = found.issues.get(comment.issueKey);
    const match = issue && matchLine(comment.body, words);
    if (!issue || !match) continue;
    hits.push({
      id: `comment:${comment.id}`,
      issue,
      place: 'comment',
      commentId: comment.id,
      ...(comment.author ? { author: comment.author } : {}),
      line: match.line,
      score: match.score,
      at: comment.createdAt,
    });
  }
  for (const description of found.descriptions) {
    const issue = found.issues.get(description.key);
    const match = issue && matchLine(description.text, words);
    if (!issue || !match) continue;
    hits.push({
      id: `description:${description.key}`,
      issue,
      place: 'description',
      line: match.line,
      score: match.score,
      at: description.at,
    });
  }
  return rankFound(hits).slice(0, limit);
}

/**
 * The people a query names as comments' writers (`by:`, `from:`) when it
 * has no words to look for: Comments then lists what they wrote.
 */
export function commentAuthors(query: string): string[] {
  const { terms } = parseSearch(query);
  const words = terms.some(
    (term) => term.kind === 'text' && !term.negated && HAS_TEXT.test(term.text),
  );
  if (words) return [];
  return terms.flatMap((term) =>
    term.kind === 'operator' &&
    !term.negated &&
    (term.name === 'by' || term.name === 'from') &&
    term.value
      ? [term.value]
      : [],
  );
}

/** A comment's first line, as read: what Comments shows when no words picked one. */
const FIRST_LINE_CHARS = 200;
const firstLine = (body: string) => {
  const line =
    body
      .split(/\n+/)
      .map((part) =>
        part
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/^(?:[-*+>]|\d+\.)\s+/, ''),
      )
      .find((part) => part !== '') ?? '';
  return line.length > FIRST_LINE_CHARS
    ? `${line.slice(0, FIRST_LINE_CHARS - 1)}…`
    : line;
};

/**
 * Comments a person wrote (`commentAuthors`) on the found issues, each with
 * its first line, newest first, at most `limit`; each comment once.
 */
export function authoredHits(
  issues: ReadonlyMap<string, Issue>,
  comments: readonly StoredComment[],
  limit: number,
): CommentSearchHit[] {
  const seen = new Set<string>();
  const hits: CommentSearchHit[] = [];
  for (const comment of [...comments].sort(
    (a, b) => b.createdAt - a.createdAt,
  )) {
    const issue = issues.get(comment.issueKey);
    if (!issue || seen.has(comment.id)) continue;
    seen.add(comment.id);
    hits.push({
      id: `comment:${comment.id}`,
      issue,
      place: 'comment',
      commentId: comment.id,
      ...(comment.author ? { author: comment.author } : {}),
      line: [{ text: firstLine(comment.body) }],
      score: 0,
      at: comment.createdAt,
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

// ── Decisions (`searchDecisions`) ───────────────────────────────────

/** A decision whose text holds the words. */
export interface DecisionSearchMatch extends Ranked {
  decision: Decision;
  line: ExcerptRun[];
}

/** Decisions whose text holds the words, best first, at most `limit`. */
export function decisionHits(
  query: string,
  decisions: readonly Decision[],
  limit: number,
): DecisionSearchMatch[] {
  const words = searchWords(query);
  if (words.length === 0) return [];
  const decided = decisions.flatMap((decision): DecisionSearchMatch[] => {
    const match = matchLine(decision.text, words);
    return match
      ? [
          {
            decision,
            line: match.line,
            score: match.score,
            at: decision.decidedAt,
          },
        ]
      : [];
  });
  return rankFound(decided).slice(0, limit);
}

// ── Counts and sections ─────────────────────────────────────────────

/** What each kind found, as the page and MCP's `search` hold it. */
export interface SearchFound {
  issues: readonly Issue[];
  comments: readonly CommentSearchHit[];
  decisions: readonly DecisionSearchMatch[];
}

/**
 * `next` in the order rows were shown (`shown`, keys): those still found
 * keep their places, new ones follow in `next`'s order, gone ones go. A
 * refreshed answer for the same query (the index catching up, a sync)
 * never moves a row under the cursor.
 */
export function keepOrder<T>(
  shown: readonly string[],
  next: readonly T[],
  keyOf: (item: T) => string,
): T[] {
  const place = new Map(shown.map((key, index) => [key, index]));
  const kept = next
    .filter((item) => place.has(keyOf(item)))
    .sort((a, b) => place.get(keyOf(a))! - place.get(keyOf(b))!);
  return [...kept, ...next.filter((item) => !place.has(keyOf(item)))];
}

/**
 * Every kind's answer for a query, in the order first shown (`keepOrder`);
 * `shown` is what the page showed for this query, null for a new query.
 */
export function stableFound<F extends SearchFound>(
  shown: F | null,
  next: F,
): F {
  if (!shown) return next;
  const keys = <T>(items: readonly T[], keyOf: (item: T) => string) =>
    items.map(keyOf);
  const byIssue = (issue: Issue) => issue.key;
  return {
    ...next,
    issues: keepOrder(keys(shown.issues, byIssue), next.issues, byIssue),
    comments: keepOrder(
      keys(shown.comments, (hit) => hit.id),
      next.comments,
      (hit) => hit.id,
    ),
    decisions: keepOrder(
      keys(shown.decisions, (one) => one.decision.id),
      next.decisions,
      (one) => one.decision.id,
    ),
  };
}

/**
 * The pills' In tabs and Pinned (⌘P's tab filter) on what was found: the
 * issues and the comments, by their issue's tab; decisions aren't an
 * issue's and stay.
 */
export function withTabFilter<F extends SearchFound>(
  found: F,
  filter: TabFilter,
  tabOf: (key: string) => IssueTab | undefined,
): F {
  if (filter === 'all') return found;
  const passes = (key: string) => passesTabFilter(filter, tabOf(key));
  return {
    ...found,
    issues: found.issues.filter((issue) => passes(issue.key)),
    comments: found.comments.filter((hit) => passes(hit.issue.key)),
  };
}

/** How many each kind found: a chip's count. */
export function searchCounts(found: SearchFound): Record<SearchKind, number> {
  return {
    issues: found.issues.length,
    comments: found.comments.length,
    decisions: found.decisions.length,
  };
}

/** The kinds a chip shows, in the page's order. */
export const kindsOfChip = (chip: SearchChip): readonly SearchKind[] =>
  chip === 'all' ? SEARCH_KINDS : [chip];

/** The chip after (or before) this one, round: Tab and ⇧Tab. */
export function nextChip(chip: SearchChip, step: 1 | -1): SearchChip {
  const index = SEARCH_CHIPS.findIndex((c) => c.id === chip);
  const next = (index + step + SEARCH_CHIPS.length) % SEARCH_CHIPS.length;
  return SEARCH_CHIPS[next].id;
}

/** `search.jira`'s results per search by default, and at most. */
export const SEARCH_JIRA_LIMIT = 20;
export const SEARCH_JIRA_MAX = 50;
