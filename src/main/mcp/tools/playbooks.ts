// Playbooks (docs/plans/playbooks.md › Playbooks): reading them, planning a
// run, and running one. A run makes Jira writes (moves, assigning,
// comments), so it asks first with Ask before changes on, as any write.

import { z } from 'zod';
import type { McpToolDef } from '../types';
import { PLAYBOOK_COMMANDS } from '../../../shared/features/playbooks/operations';
import {
  fieldsOf,
  issueKey,
  ok,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

export function playbookTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'list_playbooks',
      effect: 'read',
      description:
        "The user's playbooks: named lists of steps they run on an issue (move it along its route to a status, assign it to them, start or stop its timer, comment, ask the Assistant, open it in an outside app, run another playbook). Use plan_playbook to see what one would do on an issue.",
      input: {},
      run: () => ok({ playbooks: deps.stores.get('playbooks') }),
    }),
    tool({
      name: 'plan_playbook',
      effect: 'read',
      description:
        'What running a playbook on an issue would do, without doing it: each step, run or skipped and why, and the statuses its moves would go to (or the ones to pick from, when the project names them otherwise). The user runs it from Relay.',
      input: fieldsOf(PLAYBOOK_COMMANDS['playbooks.plan'], {
        id: z.string().min(1).describe('The playbook (list_playbooks).'),
        key: issueKey.describe('The issue (PAY-123).'),
      }),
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
    tool({
      name: 'run_playbook',
      calls: ['playbooks.run'],
      description:
        "Runs a playbook on issues, as the user's own run from Relay: each step in turn (a move along its route to a status, assigning, a timer, a comment, a skill, another playbook), skipping those whose condition doesn't hold and the optional ones named in `skip`. Plan it first with plan_playbook; a move whose status the project names otherwise takes the one picked in `statuses` (step id → status id). Returns how each step went. May wait for approval.",
      input: fieldsOf(PLAYBOOK_COMMANDS['playbooks.run'], {
        id: z.string().min(1).describe('The playbook (list_playbooks).'),
        keys: z
          .array(issueKey)
          .min(1)
          .describe('The issues to run it on (PAY-123).'),
        skip: "Optional steps' ids to leave out.",
        statuses:
          'A move step’s status, by step id, when plan_playbook gave choices.',
      }),
      run: ({ id, keys, skip, statuses }, caller) => {
        const issues = keys.map((key) => key.trim().toUpperCase());
        const name =
          deps.stores.get('playbooks').find((one) => one.id === id)?.name ?? id;
        return writeOrAsk(deps, caller, {
          tool: 'run_playbook',
          args: { id, keys, skip, statuses },
          call: {
            command: 'playbooks.run',
            params: {
              id,
              keys: issues,
              ...(skip ? { skip } : {}),
              ...(statuses ? { statuses } : {}),
            },
          },
          summary: `Run the playbook “${name}” on ${issues.join(', ')}`,
          targets: issues.length,
        });
      },
    }),
  ];
}
