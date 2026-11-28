# Actions: one vocabulary

A rule's Jira action, a playbook's step, a change set's op and `actions.run` are each an **action** (`src/shared/actions/`, `Action = { kind, ...params }`), run by one executor in main (`src/main/actions/resolve.ts`, `createActionResolver`). Overhaul Phase 5, [plans/product-overhaul.md](plans/product-overhaul.md).

## Kinds

`move`, `assign`, `comment`, `setField`, `addToRelease`, `link`, `logTime`, `startTimer`, `stopTimer`, `createIssue` (a draft), `runSkill`, `openIn`, `runPlaybook`, `addDecision`, `attachCapture` (a capture's files on the issue: `captures.attach`; in a change set, one write per file). Each has its `Effect` (`ACTION_EFFECTS`, [security.md](security.md) › Access) and a check of its shape (`actionProblem`: a sentence, or null), and reads in a few words (`actionLabel`).

- **Explicit targets.** An action names its issue by key (`key`), never "the selection"; only `createIssue` (a project) and `addDecision` (an epic, from the issue when known) name none.
- **The schema holds the constraint, not the prompt.** A value is read against the issue: a move takes a status its workflow reaches (by id or name; a refusal names those it can move to), a release one its project has (a refusal names them), a field one it takes (`ruleFieldValue`, `fieldChange`). No action takes raw JQL or a REST path; `search_jira` stays the one gated read.

## The executor

`resolve(action, { epicKey?, quote? })` answers the write an action makes (`{ call }`, a mutation, so several are one undo step: a change set's), the main command that does it (`{ command }`: assigning to me, timers, a skill, Open in, a playbook), or why not (`{ error }`).

- **Change sets** (`main/data/change-sets.ts`): each op as an action (`changeOpAction`), each one write; the set applies as one undo step.
- **A rule's Jira action** (`rules.approveAsk`, docs/rules.md): `ruleAction`; a move goes as `issues.move` does (its screen's asks open the move's dialog), a playbook (`runPlaybook`) as `playbooks.run` with the ask resolved after, the rest as the executor's write with the ask resolved in the same step.
- **A playbook's step** (`playbooks.run`, `main/features/playbooks.ts`): `playbookAction`; a move by the status picked, along its route; the rest through the executor.
- **`actions.run { action }`** (`main/features/actions.ts`): any action as the user's own change, a move as `issues.move`.
- **MCP**: `run_playbook` runs a playbook (asking first with Ask before changes on, as any Jira write), beside `plan_playbook`.

## Left out on purpose

- MCP's write tools name their own writes (each tool's `calls`): each already checks its input and makes one write, so routing it through `actions.run` would add a second path to the same write.
- Rules, playbooks and change sets keep their stored shapes, read as actions when they run (`ruleAction`, `playbookAction`, `changeOpAction`): most rule actions (Inbox, hide, notify, snooze, the Assistant, standup) are no action, so one stored format would become two.
