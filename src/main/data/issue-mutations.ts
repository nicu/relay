// Issue mutations that change local state only. `issueMarkSeen` records when
// the user last opened an issue in the app; it's never undoable and no other
// window shows it (topics `[]`). Searched for's removals are undoable: they
// snapshot the list entries they take out and put them back on undo. Links
// added in the app are local only too: undo removes or puts back the row.

import { randomUUID } from 'node:crypto';
import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { IssueLinkRepository, LocalLinkRow } from '../db/issue-links';
import type { IssueRepository } from '../db/issues';
import { urlTitle, webUrl } from './links';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

export type IssueMutations = {
  [M in Extract<MutationName, `issue${string}`>]: MutationImpl<
    MutationParams<M>
  >;
};

/** Longest title kept for a link the user added. */
const LINK_TITLE_MAX = 200;

export function createIssueMutations(deps: {
  issues: IssueRepository;
  issueLinks: IssueLinkRepository;
  now?: () => number;
  newId?: () => string;
}): IssueMutations {
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? randomUUID;

  // The row a new link becomes, made once so redo puts back the same id.
  const newLink = ({
    key,
    url: typed,
    title,
  }: MutationParams<'issueLinkAdd'>): LocalLinkRow => {
    const url = webUrl(typed);
    if (!url) throw new Error('A link must be an http or https address.');
    return {
      id: newId(),
      issue_key: key.trim().toUpperCase(),
      url: url.href,
      title: (title?.trim() || urlTitle(url)).slice(0, LINK_TITLE_MAX),
      created_at: now(),
    };
  };
  /** The stored link `id` names on `key`: `local:<uuid>` as listed, or bare. */
  const linkOf = ({ key, id }: MutationParams<'issueLinkRemove'>) => {
    const row = deps.issueLinks.get(id.replace(/^local:/, ''));
    return row && row.issue_key === key.trim().toUpperCase() ? row : null;
  };
  const remove = (keys: string[]) =>
    deps.issues.removeFromList('searched', keys);
  const removal = (
    keys: string[] | undefined,
    phrase: (what: string) => [label: string, done: string],
  ): UndoPlan | null => {
    const entries = deps.issues.entries('searched', keys);
    if (entries.length === 0) return null;
    const what =
      entries.length === 1 ? entries[0].key : `${entries.length} issues`;
    const [label, done] = phrase(what);
    const taken = entries.map((entry) => entry.key);
    return {
      label,
      done,
      capture: () => {
        const before = deps.issues.entries('searched', taken);
        return () => deps.issues.restore('searched', before);
      },
      apply: () => remove(taken),
    };
  };

  return {
    issueMarkSeen: {
      run: ({ key }) => {
        const at = now();
        deps.issues.markSeen(key, at);
        // Opening keeps a Searched for issue another month (not broadcast:
        // the list reorders next time it's read, not under the user).
        deps.issues.touch('searched', key, at);
      },
    },
    issueLinkAdd: {
      run: (params) => deps.issueLinks.put(newLink(params)),
      undoable: (params) => {
        const row = newLink(params);
        return {
          label: `Add link to ${row.issue_key}`,
          done: `Added link to ${row.issue_key}`,
          capture: () => () => deps.issueLinks.remove(row.id),
          apply: () => deps.issueLinks.put(row),
        };
      },
    },
    issueLinkRemove: {
      run: (params) => {
        const row = linkOf(params);
        if (row) deps.issueLinks.remove(row.id);
      },
      undoable: (params) => {
        const row = linkOf(params);
        if (!row) return null;
        return {
          label: `Remove link from ${row.issue_key}`,
          done: `Removed link from ${row.issue_key}`,
          capture: () => () => deps.issueLinks.put(row),
          apply: () => deps.issueLinks.remove(row.id),
        };
      },
    },
    issuesRemoveSearched: {
      run: ({ keys }) => remove(keys),
      undoable: ({ keys }) =>
        removal(keys, (what) => [
          `Remove ${what} from Searched for`,
          `Removed ${what} from Searched for`,
        ]),
    },
    issuesClearSearched: {
      run: () =>
        remove(deps.issues.entries('searched').map((entry) => entry.key)),
      undoable: () =>
        removal(undefined, () => [
          'Clear Searched for',
          'Cleared Searched for',
        ]),
    },
  };
}
