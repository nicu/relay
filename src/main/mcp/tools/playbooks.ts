// Playbooks (docs/plans/playbooks.md › Playbooks): what an agent can read
// of them. Running one makes Jira writes (moves, assigning, comments), so it
// waits for MCP's approval flow (a later step); reading is safe.

import { z } from 'zod';
import type { McpToolDef } from '../types';
import { ok, tool, type McpToolDeps } from './shared';

export function playbookTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'playbooks_list',
      mode: 'read',
      description:
        "The user's playbooks: named lists of steps they run on an issue (move it along its route to a status, assign it to them, start or stop its timer, comment, ask the Assistant, open it in an outside app, run another playbook). Use playbook_plan to see what one would do on an issue.",
      input: {},
      run: () => ok({ playbooks: deps.stores.get('playbooks') }),
    }),
    tool({
      name: 'playbook_plan',
      mode: 'read',
      description:
        'What running a playbook on an issue would do, without doing it: each step, run or skipped and why, and the statuses its moves would go to (or the ones to pick from, when the project names them otherwise). The user runs it from Relay.',
      input: {
        id: z.string().min(1).describe('The playbook (playbooks_list).'),
        issueKey: z.string().min(1).describe('The issue (PAY-123).'),
      },
      run: async ({ id, issueKey }) =>
        ok(
          await deps.commands.run('playbook.plan', {
            id,
            key: issueKey.trim().toUpperCase(),
          }),
        ),
    }),
  ];
}
