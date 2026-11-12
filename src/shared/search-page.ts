// The Search page (docs/plans/shell-redesign.md › 5, docs/ui-structure.md ›
// Search): its page ids, its kinds and chips, and the pure parts of its
// reads, so main, the read worker, MCP and the renderer find and rank alike.
// Issues are `searchIssues`; comments and descriptions `searchComments`;
// commits and code `knowledgeSearch`; docs and decisions `searchDocs`.

import type { ExcerptRun, Issue, Person } from './data/models';
import type { Decision } from './decisions';
import { parseSearch, termText } from './issue-search';
import type { SearchHit, SearchResult } from './knowledge/api';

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

/** A tab's or Recently viewed's name for a search page (`Search: diagram`). */
export const searchPageLabel = (query: string) =>
  query.trim() ? `Search: ${query.trim()}` : 'Search';

/** What the page finds, one section each. */
export type SearchKind = 'issues' | 'comments' | 'code' | 'docs';
/** A chip under the field: every kind, or one. */
export type SearchChip = 'all' | SearchKind;

export const SEARCH_KINDS: readonly SearchKind[] = [
  'issues',
  'comments',
  'code',
  'docs',
];

export const SEARCH_CHIPS: readonly { id: SearchChip; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'issues', label: 'Issues' },
  { id: 'comments', label: 'Comments' },
  { id: 'code', label: 'Code' },
  { id: 'docs', label: 'Docs' },
];

/** Each section's heading. */
export const SEARCH_SECTION_TITLES: Record<SearchKind, string> = {
  issues: 'Issues',
  comments: 'Comments and descriptions',
  code: 'Commits and code',
  docs: 'Docs and decisions',
};

/** Product knowledge's passages the Code section holds. */
export const CODE_HIT_KINDS: SearchHit['kind'][] = ['commit', 'code-comment'];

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

// ── Docs and decisions (`searchDocs`) ───────────────────────────────

/** A fetched doc's section holding the words. */
export interface DocSearchMatch extends Ranked {
  /** The doc's address (`docs_read`'s `docId`). */
  docId: string;
  title: string;
  /** The heading it's under, if any. */
  section: string | null;
  line: ExcerptRun[];
}

/** A decision whose text holds the words. */
export interface DecisionSearchMatch extends Ranked {
  decision: Decision;
  line: ExcerptRun[];
}

export interface DocsSearchResult {
  docs: DocSearchMatch[];
  decisions: DecisionSearchMatch[];
}

/** A fetched doc, as its latest version holds it. */
export interface StoredDoc {
  docId: string;
  title: string;
  text: string;
  fetchedAt: number;
}

/** A doc's text in sections: each heading with what follows it. */
function sectionsOf(text: string): { heading: string | null; text: string }[] {
  const sections: { heading: string | null; text: string }[] = [];
  let current: { heading: string | null; lines: string[] } = {
    heading: null,
    lines: [],
  };
  const flush = () => {
    if (current.heading || current.lines.some((line) => line.trim()))
      sections.push({
        heading: current.heading,
        text: current.lines.join('\n'),
      });
  };
  for (const line of text.split('\n')) {
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (heading) {
      flush();
      current = { heading: heading[1], lines: [] };
    } else current.lines.push(line);
  }
  flush();
  return sections;
}

/**
 * Docs whose title or a section hold the words, each doc once at its best
 * section, and decisions whose text does; best first, at most `limit` of
 * each. A doc's title counts as one of its lines.
 */
export function docHits(
  query: string,
  docs: readonly StoredDoc[],
  decisions: readonly Decision[],
  limit: number,
): DocsSearchResult {
  const words = searchWords(query);
  if (words.length === 0) return { docs: [], decisions: [] };
  const found: DocSearchMatch[] = [];
  for (const doc of docs) {
    let best: DocSearchMatch | null = null;
    for (const section of sectionsOf(doc.text)) {
      const lead = section.heading ?? '';
      const match = matchLine(`${lead}\n${section.text}`, words);
      if (!match) continue;
      const score = Math.max(
        match.score,
        wordsIn(`${doc.title} ${lead} ${section.text}`, words),
      );
      if (score > (best?.score ?? 0)) {
        best = {
          docId: doc.docId,
          title: doc.title,
          section: section.heading,
          line: match.line,
          score,
          at: doc.fetchedAt,
        };
      }
    }
    if (!best && wordsIn(doc.title, words) > 0) {
      best = {
        docId: doc.docId,
        title: doc.title,
        section: null,
        line: markWords(doc.title, words),
        score: wordsIn(doc.title, words),
        at: doc.fetchedAt,
      };
    }
    if (best) found.push(best);
  }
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
  return {
    docs: rankFound(found).slice(0, limit),
    decisions: rankFound(decided).slice(0, limit),
  };
}

// ── Counts and sections ─────────────────────────────────────────────

/** What each kind found, as the page and MCP's `search` hold it. */
export interface SearchFound {
  issues: readonly Issue[];
  comments: readonly CommentSearchHit[];
  code: SearchResult;
  docs: DocsSearchResult;
}

/** How many each kind found: a chip's count. */
export function searchCounts(found: SearchFound): Record<SearchKind, number> {
  return {
    issues: found.issues.length,
    comments: found.comments.length,
    code: found.code.hits.length + found.code.files.length,
    docs: found.docs.docs.length + found.docs.decisions.length,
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
