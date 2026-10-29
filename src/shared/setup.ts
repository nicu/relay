// Setup steps shown only when something is missing (docs/plans/setup.md).

/** Every step, in the order the setup window shows them. */
export const SETUP_STEPS = ['projects', 'gitEmail'] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];

/**
 * The setup window's steps after Jira is connected (store `setup.flow`):
 * the steps still to show, the first one showing; `checking` while main is
 * still finding out which are needed.
 */
export interface SetupFlow {
  checking: boolean;
  queue: SetupStepId[];
}
