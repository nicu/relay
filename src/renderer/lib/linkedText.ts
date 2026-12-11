// What `LinkedTextPresenter` draws from a run of plain text: its words, and
// the Jira keys, pull-request references and `@Full Name`s in them.

import { ISSUE_KEY_SOURCE, ISSUE_KEY_START } from '../../shared/issue-key';
import { mentionName } from '../../shared/mention-names';

/**
 * Jira keys (`ONE-2318`), pull-request references (`PR #1490`) and
 * `@Full Name` mentions (capitalised words, as Jira writes a mention in
 * text: `Ana`, not `BE`; not an e-mail address).
 */
const NAME = String.raw`\p{Lu}\p{Ll}[\p{L}'’-]*`;
const REFERENCE = new RegExp(
  String.raw`${ISSUE_KEY_START}(${ISSUE_KEY_SOURCE})\b|\b(PR #(\d+))\b|(?<![\w@.])(@${NAME}(?: ${NAME}){0,2})`,
  'gu',
);

/** One piece of linked text; `at` is where it starts (a stable key). */
export type LinkedTextPart =
  | { kind: 'text'; text: string }
  | { kind: 'issue'; at: number; key: string; whole: string }
  | { kind: 'pullRequest'; at: number; label: string; number: string }
  | {
      kind: 'person';
      at: number;
      /** `@` and the name of someone Relay knows (`mentionName`). */
      name: string;
      /** What the run held past that name (`@Trudy Turner Hi`: ` Hi`). */
      rest: string;
      whole: string;
    };

/**
 * `text` cut into its words and references. A mention ends where the name
 * of someone in `names` ends: `@Trudy Turner Hi` is Trudy.
 */
export function linkedTextParts(
  text: string,
  names: readonly string[] = [],
): LinkedTextPart[] {
  const parts: LinkedTextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(REFERENCE)) {
    const at = match.index;
    if (at > last) parts.push({ kind: 'text', text: text.slice(last, at) });
    const [whole, key, pr, number, person] = match;
    if (key) parts.push({ kind: 'issue', at, key, whole });
    else if (pr) parts.push({ kind: 'pullRequest', at, label: pr, number });
    else if (person) {
      const name = `@${mentionName(person.slice(1), names)}`;
      parts.push({
        kind: 'person',
        at,
        name,
        rest: person.slice(name.length),
        whole: person,
      });
    }
    last = at + whole.length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}
