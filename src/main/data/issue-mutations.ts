// Issue mutations that change local state only. `issueMarkSeen` records when
// the user last opened an issue in the app; it's never undoable and no other
// window shows it (topics `[]`). Searched for's removals are undoable: they
// snapshot the list entries they take out and put them back on undo.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { IssueRepository } from '../db/issues';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

export type IssueMutations = {
  [M in Extract<MutationName, `issue${string}`>]: MutationImpl<
    MutationParams<M>
  >;
};

export function createIssueMutations(deps: {
  issues: IssueRepository;
  now?: () => number;
}): IssueMutations {
  const now = deps.now ?? Date.now;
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
