// The playbooks a branch offers to run (docs/plans/playbooks.md › Triggers).

import { preference } from '../../preferences';

export const PLAYBOOKS_PREFERENCES = {
  /**
   * The playbook a new branch of an issue offers to run (docs/plans/
   * playbooks.md › Triggers); '' never.
   */
  branchPlaybook: preference<string>({
    default: 'start-work',
    scope: 'account',
    // A playbook's id, or '' for none; one since removed offers nothing.
    read: (value, { fallback }) =>
      typeof value === 'string' ? value : fallback,
  }),
  /** The playbook a merged branch of an issue offers to run; '' never. */
  mergePlaybook: preference<string>({
    default: 'ready-for-review',
    scope: 'account',
    read: (value, { fallback }) =>
      typeof value === 'string' ? value : fallback,
  }),
};
