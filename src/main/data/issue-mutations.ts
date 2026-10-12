// Issue mutations that change local state only. `issueMarkSeen` records when
// the user last opened an issue in the app; it's never undoable and no other
// window shows it (topics `[]`).

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { IssueRepository } from '../db/issues';
import type { MutationImpl } from './mutations';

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
  return {
    issueMarkSeen: {
      run: ({ key }) => deps.issues.markSeen(key, now()),
    },
  };
}
