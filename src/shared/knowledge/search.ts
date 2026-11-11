// Search over what knowledge read (docs/plans/product-knowledge.md): the
// passages full-text search found (BM25, in the index), each quoted as
// written with the words that matched and where it came from, and the
// files whose path holds the text. It finds; it never answers.

import { docTitleOf } from '../docs/model';
import type { SearchHit, SearchResult, SourceRef } from './api';
import type { HitMatch } from './hybrid';
import { issueRef, matchingFiles, type LinkIndex } from './links';
import { stem, stemsOf, tokens } from './words';
import type { Passage } from './types';

/** Most passages a search shows. */
export const SEARCH_HITS = 50;

const basename = (path: string) => path.split('/').pop() ?? path;

/** Where a passage came from, as its chip names it: `PAY-7 · Acceptance criteria`, `9c1d2e0 · relay-web`. */
export function passageSource(passage: Passage): SourceRef {
  const capture = /^capture:(.+)$/.exec(passage.itemId);
  if (capture) {
    const title = passage.headingPath[0] ?? passage.text;
    const key = passage.context.issue?.key;
    return {
      kind: 'capture',
      label: key ? `${key} · Capture · ${title}` : `Capture · ${title}`,
      captureId: capture[1],
      ...(key ? { issueKey: key } : {}),
    };
  }
  const comment = /^jira:([^#]+)#comment\/(.+)$/.exec(passage.itemId);
  if (comment) {
    return {
      kind: 'comment',
      label: `${comment[1]} · Comment`,
      issueKey: comment[1],
      commentId: comment[2],
    };
  }
  const issue = /^jira:([^#/]+)$/.exec(passage.itemId);
  if (issue) {
    const place =
      passage.headingPath.at(-1) ??
      (passage.kind === 'summary' ? 'Summary' : 'Description');
    return {
      kind: 'issue',
      label: `${issue[1]} · ${place}`,
      issueKey: issue[1],
    };
  }
  const commit = /^git:([^@#]+)@(.+)$/.exec(passage.itemId);
  if (commit) {
    const sha = passage.context.commit?.sha ?? commit[2];
    return {
      kind: 'commit',
      label: `${sha.slice(0, 7)} · ${commit[1]}`,
      repo: commit[1],
      sha,
    };
  }
  if (passage.itemId.startsWith('doc:')) {
    const url = passage.itemId.slice('doc:'.length);
    const heading = passage.headingPath.at(-1);
    const name = docTitleOf(url);
    return {
      kind: 'doc',
      label: heading ? `${name} · ${heading}` : name,
      url,
    };
  }
  const file = /^git:([^#]+)#([^/]+)\/(.+)$/.exec(passage.itemId);
  if (file) {
    const heading = passage.headingPath.at(-1);
    return {
      kind: 'doc',
      label: heading ? `${basename(file[3])} · ${heading}` : basename(file[3]),
      repo: file[1],
      path: file[3],
    };
  }
  return { kind: 'doc', label: passage.itemId };
}

/** The words of `quote` a search's words match, by stem: [start, end) pairs. */
export function matched(
  quote: string,
  words: ReadonlySet<string>,
): [number, number][] {
  return tokens(quote)
    .filter((token) => words.has(stem(token.text)))
    .map((token): [number, number] => [token.start, token.end]);
}

/**
 * A search's result: the passages search found (`passages`, in its order,
 * best first), quoted with what matched and their issue, and the files
 * whose path holds the text. `match` says how each was found, when search
 * by meaning ran too (hybrid.ts).
 */
export function searchResult(
  text: string,
  passages: readonly Passage[],
  index: LinkIndex,
  match?: ReadonlyMap<string, HitMatch>,
): SearchResult {
  const words = stemsOf(text);
  const hits = passages.slice(0, SEARCH_HITS).map((passage): SearchHit => {
    const source = passageSource(passage);
    const key = source.issueKey ?? passage.context.issue?.key;
    return {
      id: passage.id,
      kind: passage.kind,
      quote: passage.text,
      highlight: matched(passage.text, words),
      source,
      at: passage.writtenAt,
      issue: key ? issueRef(index, key) : null,
      ...(match?.has(passage.id) ? { match: match.get(passage.id) } : {}),
    };
  });
  const path = text.trim();
  return {
    hits,
    files:
      path.length >= 3 && !/\s/.test(path) ? matchingFiles(index, path) : [],
  };
}
