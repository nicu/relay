// Playbooks (docs/plans/playbooks.md › Playbooks): the `playbooks` store
// (the account's, the starters until changed), `playbooks.plan` (what a run
// on an issue would do, and which move steps need their status picked) and
// `playbooks.run` (each step as the app's own command, in order). A run from
// a window is the user's, each step an undo step; MCP's and automation's
// aren't recorded.

import { isEqual } from '../../shared/equal';
import type { IssueStatus } from '../../shared/data/models';
import {
  fillTemplate,
  planPlaybook,
  PLAYBOOK_TRIGGERS,
  STARTER_PLAYBOOKS,
  TRIGGER_PREFS,
  type Playbook,
  type PlaybookFacts,
  type PlannedStep,
  type PlaybookStepResult,
  needsPick,
  offByDefault,
  runSummary,
} from '../../shared/playbooks';
import { runInMainWindow } from '../windows/open-main';
import type { StatusRoute } from '../../shared/status-routes';
import { isRunning } from '../../shared/timers';
import type { AppContext } from '../core/context';
import type { CommandContext } from '../core/commands';
import type { Write } from '../data/mutations';
import { playbookAction } from '../../shared/actions/from';
import type { ActionResolver } from '../actions/resolve';
import { errorMessage } from '../../shared/errors';

/** How each step of a run went. */
type StepResult = PlaybookStepResult;

export function registerPlaybooks(
  context: AppContext,
  deps: {
    write: Write;
    /** The one executor (main/actions): a step is an action. */
    actions: ActionResolver;
    /** The stored issue's project, summary, status and assignee. */
    issue: (key: string) => {
      projectKey: string;
      summary: string;
      status: IssueStatus;
      assigneeId: string | null;
    } | null;
    me: () => string | null;
    /** Calls back after each committed write to the settings, where they're kept. */
    settingsWritten?: (listener: () => void) => void;
    /** The last undo step recorded so far (`app.undoSince`); none: a run isn't undone as one. */
    undoMark?: () => number;
  },
) {
  const { commands, stores, settings } = context;

  const stored = () => settings.get('playbooks') ?? [...STARTER_PLAYBOOKS];
  stores.define('playbooks', stored());
  const keep = (playbooks: Playbook[]) => {
    settings.set('playbooks', playbooks);
    stores.set('playbooks', playbooks);
  };
  // Saved, deleted or reordered (their mutations): the store follows.
  deps.settingsWritten?.(() => {
    const now = stored();
    if (!isEqual(now, stores.get('playbooks'))) stores.set('playbooks', now);
  });

  const find = (id: string) => {
    const playbook = stored().find((one) => one.id === id);
    if (!playbook) throw new Error('That playbook no longer exists.');
    return playbook;
  };

  const factsOf = (key: string): PlaybookFacts => {
    const issueKey = key.trim().toUpperCase();
    const issue = deps.issue(issueKey);
    if (!issue) throw new Error(`${issueKey} isn’t stored.`);
    return {
      key: issueKey,
      projectKey: issue.projectKey,
      summary: issue.summary,
      status: issue.status.name,
      assigneeId: issue.assigneeId,
      me: deps.me(),
      timerRunning: stores
        .get('timers')
        .entries.some(
          (entry) => entry.issueKey === issueKey && isRunning(entry),
        ),
    };
  };

  /** Where `key` can go: its moves and its routes, by status. */
  const reachable = async (key: string, origin: CommandContext) => {
    const [moves, routed] = await Promise.all([
      commands.run('issues.transitions', { key }, origin.window),
      commands.run('issues.routes', { key }, origin.window),
    ]);
    const direct = moves?.state === 'ready' ? moves.moves : [];
    const routes: StatusRoute[] = routed?.routes ?? [];
    return [
      ...direct.map((to) => ({ to, via: [] as IssueStatus[] })),
      ...routes.filter((route) => !direct.some((to) => to.id === route.to.id)),
    ];
  };

  commands.handle('playbooks.plan', async ({ id, key }, origin) => {
    const facts = factsOf(key);
    const steps = planPlaybook(find(id), facts, stored());
    const options = await reachable(facts.key, origin);
    // Each move's status, found by name; else the statuses to pick from.
    const moves: Record<string, { statusId?: string; choices: IssueStatus[] }> =
      {};
    for (const step of steps) {
      if (step.action.kind !== 'move' || step.skip) continue;
      const name = step.action.status.toLowerCase();
      const found = options.find((one) => one.to.name.toLowerCase() === name);
      moves[step.id] = found
        ? { statusId: found.to.id, choices: [] }
        : { choices: options.map((one) => one.to) };
    }
    return { key: facts.key, projectKey: facts.projectKey, steps, moves };
  });

  /**
   * Remembers a status picked for a project on the move step `stepId` (a
   * path through nested playbooks: the last part names the step, the part
   * before it its playbook's step that runs it).
   */
  const remember = (
    playbookId: string,
    stepId: string,
    projectKey: string,
    status: string,
  ) => {
    const all = stored();
    let book = all.find((one) => one.id === playbookId);
    const parts = stepId.split('/');
    for (const part of parts.slice(0, -1)) {
      const step = book?.steps.find((one) => one.id === part);
      book =
        step?.action.kind === 'playbook'
          ? all.find((one) => one.id === (step.action as { id: string }).id)
          : undefined;
    }
    if (!book) return;
    const owner = book.id;
    const last = parts.at(-1);
    keep(
      all.map((one) =>
        one.id !== owner
          ? one
          : {
              ...one,
              steps: one.steps.map((step) =>
                step.id === last && step.action.kind === 'move'
                  ? {
                      ...step,
                      action: {
                        ...step.action,
                        byProject: {
                          ...step.action.byProject,
                          [projectKey]: status,
                        },
                      },
                    }
                  : step,
              ),
            },
      ),
    );
  };

  /** One step, as the app's own command; how it went. */
  const runStep = async (
    step: PlannedStep,
    facts: PlaybookFacts,
    statusId: string | undefined,
    origin: CommandContext,
  ): Promise<StepResult> => {
    const result = (state: StepResult['state'], reason?: string) => ({
      id: step.id,
      label: step.label,
      state,
      ...(reason ? { reason } : {}),
    });
    const { key } = facts;
    const win = origin.window;
    if (step.action.kind === 'move') {
      // A move goes as a user's does: along its route, by the status picked.
      if (!statusId)
        return result('skipped', `no status ${step.action.status} to move to`);
      const moved = await commands.run('issues.move', { key, statusId }, win);
      if (moved?.state === 'asks')
        return {
          ...result('failed', `the move wants ${moved.missing.join(', ')}`),
          moveAsks: statusId,
        };
      if (moved?.state === 'gone')
        return result('failed', 'the workflow no longer leads there');
      return result('done');
    }
    // The rest: the step as an action, through the one executor.
    const action = playbookAction(step.action, key, (text) =>
      fillTemplate(text, facts),
    );
    const resolved = await deps.actions.resolve(action);
    if ('error' in resolved) return result('failed', resolved.error);
    if ('call' in resolved) {
      deps.write(resolved.call.mutation, resolved.call.params as never, {
        record: !!win,
      });
    } else {
      await commands.run(
        resolved.command.id,
        resolved.command.params as never,
        win,
      );
    }
    return action.kind === 'runSkill'
      ? result('done', 'it drafts; you post it')
      : result('done');
  };

  commands.handle(
    'playbooks.run',
    async (
      { id, keys, skip = [], statuses = {}, remember: keepPicks },
      origin,
    ) => {
      const playbook = find(id);
      const runs = [];
      for (const key of keys) {
        const facts = factsOf(key);
        const plan = planPlaybook(playbook, facts, stored());
        const options = await reachable(facts.key, origin);
        const steps: StepResult[] = [];
        for (const step of plan) {
          if (step.skip || (step.optional && skip.includes(step.id))) {
            steps.push({
              id: step.id,
              label: step.label,
              state: 'skipped',
              ...(step.skip ? { reason: step.skip } : {}),
            });
            continue;
          }
          let statusId: string | undefined;
          if (step.action.kind === 'move') {
            const name = step.action.status.toLowerCase();
            statusId =
              statuses[step.id] ??
              options.find((one) => one.to.name.toLowerCase() === name)?.to.id;
            const picked = statuses[step.id]
              ? options.find((one) => one.to.id === statuses[step.id])?.to
              : undefined;
            if (picked && keepPicks) {
              remember(id, step.id, facts.projectKey, picked.name);
            }
          }
          try {
            steps.push(await runStep(step, facts, statusId, origin));
          } catch (error) {
            steps.push({
              id: step.id,
              label: step.label,
              state: 'failed',
              reason: errorMessage(error),
            });
          }
        }
        runs.push({ key: facts.key, steps });
      }
      return { runs };
    },
  );

  // A playbook a branch offered, run from its notification or toast
  // (docs/plans/notifications.md › Start work from the notification): with
  // nothing to pick, run as it stands and told how it went, Undo taking the
  // whole run back; with a status to pick, its run dialog, Relay asking to
  // be brought forward.
  commands.handle('playbooks.runOffered', async ({ id, key }, origin) => {
    const playbook = find(id);
    const plan = await commands.run(
      'playbooks.plan',
      { id, key },
      origin.window,
    );
    if (!plan) return { state: 'asks' as const };
    if (needsPick(plan)) {
      void runInMainWindow(context, 'playbooks.open', { id, key: plan.key });
      context.outbound.attention('until-focused');
      return { state: 'asks' as const };
    }
    const before = deps.undoMark?.() ?? 0;
    const result = await commands.run(
      'playbooks.run',
      { id, keys: [plan.key], skip: offByDefault(plan) },
      origin.window,
    );
    const after = deps.undoMark?.() ?? 0;
    const runs = result?.runs ?? [];
    const steps = runs[0]?.steps ?? [];
    const label = `${playbook.name} on ${plan.key}`;
    const asked = steps.find((step) => step.moveAsks);
    const fix = asked?.moveAsks && {
      label: 'Log work and move…',
      call: {
        id: 'issues.moveWithFields' as const,
        params: {
          key: plan.key,
          statusId: asked.moveAsks,
          logWork: true as const,
        },
      },
    };
    const undo = deps.undoMark &&
      after > before && {
        label: 'Undo',
        call: {
          id: 'app.undoSince' as const,
          params: { after: before, through: after, label },
        },
      };
    const said = (state: PlaybookStepResult['state']) =>
      steps.filter((step) => step.state === state);
    void commands.run(
      'notify.post',
      {
        key: `playbook:${id}:${plan.key}`,
        title: label,
        body: [
          ...said('done').map((step) => step.label),
          ...said('failed').map(
            (step) => `${step.label} failed (${step.reason ?? 'no reason'})`,
          ),
        ].join(' · '),
        message: runSummary(playbook.name, runs),
        issueKey: plan.key,
        open: { id: 'issues.peek', params: { key: plan.key } },
        actions: fix ? [fix] : undo ? [undo] : [],
        when: 'unfocused',
        // A move still waits on the user: until it's answered.
        ...(fix ? { sticky: true, attention: 'until-focused' as const } : {}),
      },
      null,
    );
    return { state: 'ran' as const, runs };
  });

  // Triggers (docs/plans/playbooks.md › Triggers): the playbook a new branch
  // or a merge offers, through the preference git-watch reads.
  commands.handle('playbooks.setTrigger', ({ trigger, id }, origin) => {
    if (!PLAYBOOK_TRIGGERS.includes(trigger)) {
      throw new Error(`No trigger “${String(trigger)}”.`);
    }
    if (id !== null) find(id);
    return commands.run(
      'settings.set',
      {
        key: TRIGGER_PREFS[trigger],
        value: id ?? '',
      },
      origin.window,
    );
  });
}
