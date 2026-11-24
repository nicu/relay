// A playbook's run dialog and its outcome, in words (docs/plans/
// playbooks.md › Playbooks). Pure.

import type { CommandResult } from '../../shared/commands';
import type { IssueStatus } from '../../shared/data/models';
import { plural } from '../../shared/format';

type Plan = CommandResult<'playbooks.plan'>;
type Runs = CommandResult<'playbooks.run'>['runs'];

/** The dialog's rows, picks and button, as the plan and the choices so far say. */
export function playbookRunView(
  plan: Plan,
  {
    skip,
    statuses,
    remember,
  }: {
    skip: ReadonlySet<string>;
    statuses: Readonly<Record<string, IssueStatus>>;
    remember: boolean;
  },
) {
  const steps: PlaybookStepView[] = plan.steps.map((step) => ({
    id: step.id,
    label: step.label,
    description: step.skip
      ? `Skipped: ${step.skip}`
      : [step.from && `From “${step.from}”`, step.optional ? '' : 'Always runs']
          .filter(Boolean)
          .join(' · '),
    checked: !step.skip && !skip.has(step.id),
    toggles: step.optional && !step.skip,
  }));
  const picks = Object.entries(plan.moves)
    .filter(([, move]) => !move.statusId)
    .map(([stepId, move]) => {
      const step = plan.steps.find((one) => one.id === stepId);
      const named = step?.action.kind === 'move' ? step.action.status : '';
      const picked = statuses[stepId];
      return {
        stepId,
        label: `Status for “${named}”: ${picked ? picked.name : 'Pick…'}`,
        choices: move.choices,
      };
    });
  const unpicked = picks.filter(
    (pick) => !statuses[pick.stepId] && !skip.has(pick.stepId),
  );
  const running = steps.filter((step) => step.checked).length;
  return {
    steps,
    stepsState: together(running, steps.length),
    picks,
    remember: Object.keys(statuses).length
      ? { label: `Remember for ${plan.projectKey}`, checked: remember }
      : null,
    runLabel: `Run ${plural(running, 'step')}`,
    canRun: running > 0 && unpicked.length === 0,
  };
}

/** Ticks together: all of them, some, or none. */
function together(checked: number, total: number): 'on' | 'some' | 'off' {
  if (checked === 0) return 'off';
  return checked === total ? 'on' : 'some';
}

/** How a run went: `Start work on INS-1: 3 done` or what failed and why. */
export function runSummary(name: string, runs: Runs): string {
  return runs
    .map((run) => {
      const done = run.steps.filter((step) => step.state === 'done').length;
      const failed = run.steps.filter((step) => step.state === 'failed');
      const head = `${name} on ${run.key}: ${done} done`;
      return failed.length === 0
        ? head
        : `${head}; ${failed.map((step) => `${step.label} failed (${step.reason ?? 'no reason'})`).join('; ')}`;
    })
    .join('. ');
}

/** A move whose status the issue's project names otherwise: picked here. */
export interface PlaybookPickView {
  stepId: string;
  /** `Status for “In Progress”: Construction`. */
  label: string;
  onPick: () => void;
}

/** A step as the run dialog shows it. */
export interface PlaybookStepView {
  id: string;
  label: string;
  /** Why it's skipped, where it comes from, or that it always runs. */
  description: string;
  checked: boolean;
  /** Only optional steps can be ticked off; skipped ones never run. */
  toggles: boolean;
}
