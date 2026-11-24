// Playbooks (docs/plans/playbooks.md › Playbooks): the `playbooks` store
// (the account's, the starters until changed), `playbooks.plan` (what a run
// on an issue would do, and which move steps need their status picked) and
// `playbooks.run` (each step as the app's own command, in order). A run from
// a window is the user's, each step an undo step; MCP's and automation's
// aren't recorded.

import type { IssueStatus } from '../../shared/data/models';
import type { CommandParams } from '../../shared/commands';
import {
  fillTemplate,
  planPlaybook,
  PLAYBOOK_TRIGGERS,
  playbookProblem,
  STARTER_PLAYBOOKS,
  TRIGGER_PREFS,
  type Playbook,
  type PlaybookFacts,
  type PlannedStep,
} from '../../shared/playbooks';
import type { StatusRoute } from '../../shared/status-routes';
import { isRunning } from '../../shared/timers';
import type { AppContext } from '../core/context';
import type { CommandContext } from '../core/commands';
import type { Write } from '../data/mutations';
import type { Topic } from '../../shared/data/topics';
import { errorMessage } from '../../shared/errors';

/** How each step of a run went. */
export interface StepResult {
  id: string;
  label: string;
  state: 'done' | 'skipped' | 'failed';
  reason?: string;
}

export function registerPlaybooks(
  context: AppContext,
  deps: {
    write: Write;
    /** The stored issue's project, summary, status and assignee. */
    issue: (key: string) => {
      projectKey: string;
      summary: string;
      status: IssueStatus;
      assigneeId: string | null;
    } | null;
    me: () => string | null;
    /** Data changes announced: the playbooks' mutations among them. */
    onChanged?: (listener: (topics: Topic[]) => void) => void;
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
  deps.onChanged?.((changed) => {
    if (changed.includes('playbooks')) stores.set('playbooks', stored());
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
    const action = step.action;
    switch (action.kind) {
      case 'move': {
        if (!statusId)
          return result('skipped', `no status ${action.status} to move to`);
        const moved = await commands.run(
          'issues.moveTo',
          { key, statusId },
          win,
        );
        if (moved?.state === 'asks')
          return result('failed', `the move wants ${moved.missing.join(', ')}`);
        if (moved?.state === 'gone')
          return result('failed', 'the workflow no longer leads there');
        return result('done');
      }
      case 'assignToMe':
        await commands.run('issues.assignToMe', { key }, win);
        return result('done');
      case 'startTimer':
        await commands.run(
          'timers.start',
          { key, source: 'playbook', from: 'playbook' },
          win,
        );
        return result('done');
      case 'stopTimer':
        await commands.run('timers.stop', { key }, win);
        return result('done');
      case 'comment':
        deps.write(
          'issueCommentAdd',
          { key, body: fillTemplate(action.text, facts) },
          { record: !!win },
        );
        return result('done');
      case 'askAssistant':
        await commands.run(
          'assistant.runSkill',
          { skillId: action.skillId, issueKey: key },
          win,
        );
        return result('done', 'it drafts; you post it');
      case 'openIn':
        await commands.run(
          'agents.open',
          {
            target: action.target as CommandParams<'agents.open'>['target'],
            tags: [key],
          },
          win,
        );
        return result('done');
    }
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

  commands.handle('playbooks.save', ({ playbooks }) => {
    for (const playbook of playbooks) {
      const problem = playbookProblem(playbook, playbooks);
      if (problem) throw new Error(problem);
    }
    keep(playbooks);
  });

  // Triggers (docs/plans/playbooks.md › Triggers): the playbook a new branch
  // or a merge offers, through the preference git-watch reads.
  commands.handle('playbooks.setTrigger', ({ trigger, id }) => {
    if (!PLAYBOOK_TRIGGERS.includes(trigger)) {
      throw new Error(`No trigger “${String(trigger)}”.`);
    }
    if (id !== null) find(id);
    return commands.run('settings.set', {
      key: TRIGGER_PREFS[trigger],
      value: id ?? '',
    });
  });
}
