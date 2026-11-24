// Playbooks (docs/plans/playbooks.md › Playbooks): what an agent can read
// of them. Running one makes Jira writes (moves, assigning, comments), so it
// waits for MCP's approval flow (a later step); reading is safe.

import { z } from 'zod';
import type { McpToolDef } from '../types';
import { issueKey, ok, tool, type McpToolDeps } from './shared';

export function playbookTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'list_playbooks',
      description:
        "The user's playbooks: named lists of steps they run on an issue (move it along its route to a status, assign it to them, start or stop its timer, comment, ask the Assistant, open it in an outside app, run another playbook). Use plan_playbook to see what one would do on an issue.",
      input: {},
      run: () => ok({ playbooks: deps.stores.get('playbooks') }),
    }),
    tool({
      name: 'plan_playbook',
      description:
        'What running a playbook on an issue would do, without doing it: each step, run or skipped and why, and the statuses its moves would go to (or the ones to pick from, when the project names them otherwise). The user runs it from Relay.',
      input: {
        id: z.string().min(1).describe('The playbook (list_playbooks).'),
        key: issueKey.describe('The issue (PAY-123).'),
      },
      run: async ({ id, key }) =>
        ok(
          await deps.commands.run(
            'playbooks.plan',
            {
              id,
              key: key.trim().toUpperCase(),
            },
            null,
          ),
        ),
    }),
  ];
}
