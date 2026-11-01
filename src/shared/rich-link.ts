// What a link in rich text is, so comments, answers and descriptions agree.

import { ISSUE_KEY_SOURCE } from './issue-key';
import { isSafeUrl, linkTargetToShow } from './markdown';

/** A link straight to an issue (`…/browse/ONE-12`). */
const BROWSE = new RegExp(
  String.raw`/browse/(${ISSUE_KEY_SOURCE})/?(?:[?#].*)?$`,
);

export type RichLink =
  /** To an issue: drawn as its key. */
  | { kind: 'issue'; key: string }
  /** A safe web link; `target`: its real host, when it should show. */
  | { kind: 'web'; target?: string }
  /** Anything else: just its text. */
  | { kind: 'text' };

/** Reads a link; `revealTarget` shows every web link's host. */
export function richLink(
  href: string,
  label: string,
  revealTarget?: boolean,
): RichLink {
  const key = BROWSE.exec(href)?.[1];
  if (key) return { kind: 'issue', key };
  if (!isSafeUrl(href)) return { kind: 'text' };
  return {
    kind: 'web',
    target: linkTargetToShow(href, label, revealTarget) || undefined,
  };
}
