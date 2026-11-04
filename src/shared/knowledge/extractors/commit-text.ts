// A commit's message as one passage (plan §4.1): the subject and the body,
// without trailers, and for a pull request's merge the PR's title instead
// of "Merge pull request #12 from x/y".

import type { ItemExtractor } from '../types';

/** Trailers that say who, not what (lower case, before the colon). */
const TRAILERS = new Set([
  'signed-off-by',
  'co-authored-by',
  'co-developed-by',
  'reviewed-by',
  'acked-by',
  'tested-by',
  'reported-by',
  'suggested-by',
  'helped-by',
  'cc',
  'change-id',
]);

const isTrailer = (line: string) => {
  const colon = line.indexOf(':');
  return colon > 0 && TRAILERS.has(line.slice(0, colon).trim().toLowerCase());
};

const MERGE_PR = /^Merge pull request #\d+ from \S+$/;
const BULLET = /^\s*(?:[-*•]|\d{1,9}[.)])\s/;

/**
 * Wrapped lines joined back into their paragraph, so a sentence isn't cut
 * at column 72; a bullet keeps its own line, and paragraphs stay apart.
 */
function unwrap(text: string): string {
  const paragraphs: string[] = [];
  let lines: string[] = [];
  const flush = () => {
    if (lines.length) paragraphs.push(lines.join('\n'));
    lines = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) flush();
    else if (lines.length && !BULLET.test(raw)) {
      lines[lines.length - 1] += ` ${line}`;
    } else lines.push(line);
  }
  flush();
  return paragraphs.join('\n\n');
}

/** The message a commit's passage holds. */
export function commitMessage(subject: string, body: string): string {
  const lines = body
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !isTrailer(line));
  let title = subject.trim();
  if (MERGE_PR.test(title)) {
    const at = lines.findIndex((line) => line.trim());
    title = at < 0 ? '' : lines[at].trim();
    if (at >= 0) lines.splice(0, at + 1);
  }
  return [title, unwrap(lines.join('\n'))].filter(Boolean).join('\n\n');
}

export const commitText: ItemExtractor = {
  id: 'knowledge.commit-text',
  version: 1,
  kinds: ['git.commit'],
  extract(item) {
    if (item.kind !== 'git.commit') return {};
    const { repo, sha, subject, body } = item.content;
    const text = commitMessage(subject, body);
    if (!text) return {};
    return {
      passages: [
        {
          kind: 'commit',
          locator: 'message',
          headingPath: [],
          text,
          author: item.author,
          writtenAt: item.occurredAt,
          commit: { repo, sha },
        },
      ],
    };
  },
};
