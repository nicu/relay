import type { IssueStatus } from './data/models';
import { errorMessage } from './errors';
// Playbooks (docs/plans/playbooks.md › Playbooks): named lists of steps
// run on an issue, each one of the app's own actions (a move along its
// route, assigning, a timer, a comment, the Assistant, an outside app,
// another playbook). Pure: the model, the starters, and what a run would do
// (`planPlaybook`); main runs it, the window shows the plan to tick.

/** What a step does: each is one of the app's commands. */
export type PlaybookAction =
  /**
   * Move to the status of that name, along its route when several moves
   * away; `byProject`: the status picked for a project whose workflow names
   * it otherwise (Construction for In Progress), remembered from a run.
   */
  | { kind: 'move'; status: string; byProject?: Record<string, string> }
  | { kind: 'assignToMe' }
  | { kind: 'startTimer' }
  | { kind: 'stopTimer' }
  /** A comment; `{key}` and `{summary}` filled in. */
  | { kind: 'comment'; text: string }
  /** A skill of the Assistant on the issue: it drafts, the user posts. */
  | { kind: 'askAssistant'; skillId: string; skillName: string }
  /** The issue in an outside AI app (`agents.open`). */
  | { kind: 'openIn'; target: string; targetName: string }
  /** Another playbook's steps, as part of this run. */
  | { kind: 'playbook'; id: string };

/** When a step applies; none: always. */
export type PlaybookCondition =
  | { kind: 'unassigned' }
  | { kind: 'assignedToMe' }
  | { kind: 'timerRunning' }
  | { kind: 'timerStopped' };

export interface PlaybookStep {
  id: string;
  action: PlaybookAction;
  when?: PlaybookCondition;
  /** A tick in the run dialog; `on`: ticked to start with. Required steps always run. */
  optional?: boolean;
  on?: boolean;
}

export interface Playbook {
  id: string;
  name: string;
  description?: string;
  steps: PlaybookStep[];
}

/** What a plan reads about the issue it would run on. */
export interface PlaybookFacts {
  key: string;
  projectKey: string;
  summary: string;
  /** Its status's name. */
  status: string;
  assigneeId: string | null;
  me: string | null;
  timerRunning: boolean;
}

/** A step as a run would make it, nested playbooks' steps flattened in. */
export interface PlannedStep {
  /** Its path: `s2`, or `s3/s1` for a nested playbook's first step. */
  id: string;
  action: Exclude<PlaybookAction, { kind: 'playbook' }>;
  /** `Move to Construction`, `Start timer`. */
  label: string;
  /** The playbook it comes from, when nested: `From “Ready for review”`. */
  from?: string;
  /** Skipped, and why: its condition doesn't hold, or there's nothing to do. */
  skip?: string;
  optional: boolean;
  on: boolean;
}

/** The longest chain of playbooks running playbooks. */
const MAX_DEPTH = 5;

const holds = (
  when: PlaybookCondition | undefined,
  facts: PlaybookFacts,
): string | null => {
  if (!when) return null;
  switch (when.kind) {
    case 'unassigned':
      return facts.assigneeId ? 'it is assigned' : null;
    case 'assignedToMe':
      return facts.assigneeId && facts.assigneeId === facts.me
        ? null
        : 'it isn’t assigned to you';
    case 'timerRunning':
      return facts.timerRunning ? null : 'no timer runs on it';
    case 'timerStopped':
      return facts.timerRunning ? 'its timer already runs' : null;
  }
};

/** A step's words, as the run dialog and the result say it. */
export function actionLabel(
  action: Exclude<PlaybookAction, { kind: 'playbook' }>,
): string {
  switch (action.kind) {
    case 'move':
      return `Move to ${action.status}`;
    case 'assignToMe':
      return 'Assign to me';
    case 'startTimer':
      return 'Start timer';
    case 'stopTimer':
      return 'Stop timer';
    case 'comment':
      return `Comment “${action.text.length > 40 ? `${action.text.slice(0, 39)}…` : action.text}”`;
    case 'askAssistant':
      return `Ask the Assistant: ${action.skillName}`;
    case 'openIn':
      return `Open in ${action.targetName}`;
  }
}

/** Nothing for the step to do on this issue (already there, already running). */
const nothingToDo = (
  action: Exclude<PlaybookAction, { kind: 'playbook' }>,
  facts: PlaybookFacts,
): string | null => {
  if (action.kind === 'move' && action.status === facts.status)
    return `it is in ${action.status}`;
  if (action.kind === 'assignToMe' && facts.me && facts.assigneeId === facts.me)
    return 'it is yours';
  if (action.kind === 'startTimer' && facts.timerRunning)
    return 'its timer runs';
  if (action.kind === 'stopTimer' && !facts.timerRunning)
    return 'no timer runs on it';
  return null;
};

/**
 * What running `playbook` on an issue would do: its steps in order, nested
 * playbooks' flattened in, each to run or skipped with why. A playbook that
 * would run itself (or chains past `MAX_DEPTH`) is refused.
 */
export function planPlaybook(
  playbook: Playbook,
  facts: PlaybookFacts,
  all: readonly Playbook[],
): PlannedStep[] {
  const walk = (
    book: Playbook,
    prefix: string,
    chain: readonly string[],
  ): PlannedStep[] => {
    if (chain.includes(book.id)) {
      throw new Error(`“${book.name}” runs itself: take that step out.`);
    }
    if (chain.length >= MAX_DEPTH) {
      throw new Error(`Playbooks run each other more than ${MAX_DEPTH} deep.`);
    }
    return book.steps.flatMap((step): PlannedStep[] => {
      const id = `${prefix}${step.id}`;
      if (step.action.kind === 'playbook') {
        const nestedId = step.action.id;
        const nested = all.find((one) => one.id === nestedId);
        if (!nested) return [];
        const inner = walk(nested, `${id}/`, [...chain, book.id]);
        const skip = holds(step.when, facts);
        return inner.map((planned) => ({
          ...planned,
          from: planned.from ?? nested.name,
          ...(skip ? { skip } : {}),
          optional: planned.optional || !!step.optional,
          on: planned.on && (step.optional ? step.on !== false : true),
        }));
      }
      const action =
        step.action.kind === 'move'
          ? {
              ...step.action,
              status: moveTarget(step.action, facts.projectKey),
            }
          : step.action;
      const skip = holds(step.when, facts) ?? nothingToDo(action, facts);
      return [
        {
          id,
          action,
          label: actionLabel(action),
          ...(skip ? { skip } : {}),
          optional: !!step.optional,
          on: step.optional ? step.on !== false : true,
        },
      ];
    });
  };
  return walk(playbook, '', []);
}

/** The status a move step goes to on a project: as picked for it, else as named. */
export function moveTarget(
  action: Extract<PlaybookAction, { kind: 'move' }>,
  projectKey: string,
): string {
  return action.byProject?.[projectKey] ?? action.status;
}

/** A comment's text with `{key}` and `{summary}` filled in. */
export function fillTemplate(text: string, facts: PlaybookFacts): string {
  return text
    .replaceAll('{key}', facts.key)
    .replaceAll('{summary}', facts.summary);
}

/** Why a playbook can't be kept as it is; null when it can. */
export function playbookProblem(
  playbook: Playbook,
  all: readonly Playbook[],
): string | null {
  if (!playbook.name.trim()) return 'A playbook needs a name.';
  try {
    planPlaybook(
      playbook,
      {
        key: 'X-1',
        projectKey: 'X',
        summary: '',
        status: '',
        assigneeId: null,
        me: null,
        timerRunning: false,
      },
      all.map((one) => (one.id === playbook.id ? playbook : one)),
    );
    return null;
  } catch (error) {
    return errorMessage(error);
  }
}

/**
 * The playbooks a new account starts with (docs/plans/playbooks.md ›
 * Starters). A move names its status as most workflows do; one that
 * doesn't exist on an issue's project is offered as a choice when run.
 */
export const STARTER_PLAYBOOKS: readonly Playbook[] = [
  {
    id: 'start-work',
    name: 'Start work',
    description: 'Move it on, take it, and time it.',
    steps: [
      {
        id: 's1',
        action: { kind: 'move', status: 'In Progress' },
        optional: true,
        on: true,
      },
      {
        id: 's2',
        action: { kind: 'assignToMe' },
        when: { kind: 'unassigned' },
      },
      { id: 's3', action: { kind: 'startTimer' } },
    ],
  },
  {
    id: 'ready-for-review',
    name: 'Ready for review',
    description: 'Stop the timer and hand it to review.',
    steps: [
      { id: 's1', action: { kind: 'stopTimer' } },
      {
        id: 's2',
        action: { kind: 'move', status: 'In Review' },
        optional: true,
        on: true,
      },
    ],
  },
  {
    id: 'done',
    name: 'Done',
    description: 'Stop the timer and close it.',
    steps: [
      { id: 's1', action: { kind: 'stopTimer' } },
      {
        id: 's2',
        action: { kind: 'move', status: 'Done' },
        optional: true,
        on: true,
      },
    ],
  },
];

// ── Triggers (docs/plans/playbooks.md › Triggers) ───────────────────────
// What git offers a playbook for: a new branch naming an issue, or its
// branch merged. Each trigger offers one playbook or none, kept in the
// preferences `branchPlaybook` / `mergePlaybook` ('' none); one playbook
// may be offered for both.

export type PlaybookTrigger = 'branch' | 'merge';

export const PLAYBOOK_TRIGGERS: readonly PlaybookTrigger[] = [
  'branch',
  'merge',
];

/** The preference each trigger keeps its playbook in. */
export const TRIGGER_PREFS = {
  branch: 'branchPlaybook',
  merge: 'mergePlaybook',
} as const;

/** Menus' and the editor's words for each trigger. */
export const TRIGGER_LABELS: Record<PlaybookTrigger, string> = {
  branch: 'On a new branch',
  merge: 'On a merge',
};

/** The playbook editor's words: what happens in git. */
export const TRIGGER_EVENTS: Record<PlaybookTrigger, string> = {
  branch: 'A new branch names the issue',
  merge: 'The issue’s branch is merged',
};

/** What each trigger offers now: a playbook id, or '' for none. */
export type TriggerPrefs = Record<
  (typeof TRIGGER_PREFS)[PlaybookTrigger],
  string
>;

/** The triggers that offer this playbook, in order. */
export const triggersOf = (
  prefs: TriggerPrefs,
  id: string,
): PlaybookTrigger[] =>
  PLAYBOOK_TRIGGERS.filter((trigger) => prefs[TRIGGER_PREFS[trigger]] === id);

/**
 * A trigger flipped for a playbook: on, it offers this one (instead of any
 * other); off, it offers nothing.
 */
export function toggledTrigger(
  prefs: TriggerPrefs,
  trigger: PlaybookTrigger,
  id: string,
): { trigger: PlaybookTrigger; id: string | null } {
  return {
    trigger,
    id: prefs[TRIGGER_PREFS[trigger]] === id ? null : id,
  };
}

/** "On a New Branch · On a Merge", or "Only when run" with none. */
export const triggersText = (triggers: readonly PlaybookTrigger[]): string =>
  triggers.length
    ? triggers.map((trigger) => TRIGGER_LABELS[trigger]).join(' · ')
    : 'Only when run';

/** What `playbooks.plan` says a run would do: its steps, and each move's status or the statuses to pick. */
export interface PlaybookPlan {
  key: string;
  projectKey: string;
  steps: PlannedStep[];
  moves: Record<string, { statusId?: string; choices: IssueStatus[] }>;
}

/** How one step of a run went. */
export interface PlaybookStepResult {
  id: string;
  label: string;
  state: 'done' | 'skipped' | 'failed';
  reason?: string;
  /** A move its screen wanted more for (a worklog, a field): the status, for Log work and move. */
  moveAsks?: string;
}

/** A run on one issue: how each step went. */
export interface PlaybookRun {
  key: string;
  steps: PlaybookStepResult[];
}

/** The optional steps a run leaves out unless ticked: those not on to start with. */
export const offByDefault = (plan: Pick<PlaybookPlan, 'steps'>) =>
  plan.steps.filter((step) => step.optional && !step.on).map((step) => step.id);

/**
 * A run as it stands (optional steps as they start) needs the user: a move
 * that would run has no status found, only statuses to pick. What a move's
 * screen asks for is Jira's to say as it's made.
 */
export function needsPick(plan: PlaybookPlan) {
  const off = new Set(offByDefault(plan));
  return plan.steps.some(
    (step) =>
      step.action.kind === 'move' &&
      !step.skip &&
      !off.has(step.id) &&
      !plan.moves[step.id]?.statusId,
  );
}

/** How a run went: `Start work on INS-1: 3 done` or what failed and why. */
export function runSummary(name: string, runs: PlaybookRun[]): string {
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
