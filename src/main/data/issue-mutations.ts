// Issue mutations, one family per file in issue-writes/, composed here.
// `issueMarkSeen` changes local state only: it records when the user last
// opened an issue in the app, is never undoable and no other window shows it
// (topics `[]`).

import { randomUUID } from 'node:crypto';
import { attachmentMutations } from './issue-writes/attachments';
import { commentMutations } from './issue-writes/comments';
import type { IssueMutationDeps, IssueMutations } from './issue-writes/context';
import { creationMutations } from './issue-writes/create';
import { fieldMutations } from './issue-writes/fields';
import { linkMutations, relationMutations } from './issue-writes/links';
import { statusMutations } from './issue-writes/status';

export type { IssueMutations } from './issue-writes/context';

export function createIssueMutations(deps: IssueMutationDeps): IssueMutations {
  const context = {
    ...deps,
    now: deps.now ?? Date.now,
    newId: deps.newId ?? randomUUID,
  };
  return {
    issueMarkSeen: {
      run: ({ key }) => {
        const at = context.now();
        deps.issues.markSeen(key, at);
        // Opening keeps a looked-up issue stored another month.
        deps.issues.touch('searched', key, at);
      },
    },
    ...linkMutations(context),
    ...relationMutations(context),
    ...commentMutations(context),
    ...creationMutations(context),
    ...attachmentMutations(context),
    ...fieldMutations(context),
    ...statusMutations(context),
  };
}
