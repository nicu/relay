// Playbooks (docs/plans/playbooks.md › Playbooks): what one would do on an
// issue, and running it, each step as the app's own command.

import { z } from 'zod';
import { command, typed } from '../../operations';
import type { IssueStatus } from '../../data/models';
import type { PlannedStep } from '../../playbooks';

export const PLAYBOOK_COMMANDS = {
  /**
   * What running a playbook on an issue would do: its steps (nested ones
   * flattened in), each to run or skipped with why, and for each move its
   * status found by name, else the statuses to pick from.
   */
  'playbooks.plan': command({
    host: 'main',
    title: 'Plan playbook',
    input: z.object({ id: z.string(), key: z.string() }),
    output: typed<{
      key: string;
      projectKey: string;
      steps: PlannedStep[];
      moves: Record<string, { statusId?: string; choices: IssueStatus[] }>;
    }>(),
  }),
  /**
   * Runs a playbook on issues, each step as the app's own command: `skip`
   * the optional steps unticked, `statuses` a move step's picked status by
   * step id (`remember`: kept for the issue's project).
   */
  'playbooks.run': command({
    host: 'main',
    title: 'Run playbook',
    input: z.object({
      id: z.string(),
      keys: z.array(z.string()),
      skip: z.array(z.string()).optional(),
      statuses: z.record(z.string(), z.string()).optional(),
      remember: z.boolean().optional(),
    }),
    output: typed<{
      runs: {
        key: string;
        steps: {
          id: string;
          label: string;
          state: 'done' | 'skipped' | 'failed';
          reason?: string;
        }[];
      }[];
    }>(),
  }),
};
