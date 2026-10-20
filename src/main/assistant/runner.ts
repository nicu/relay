import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { utilityProcess, type UtilityProcess } from 'electron';
import {
  endpointUrl,
  type AssistantJob,
  type AssistantRun,
} from '../../shared/assistant';
import { mutationTopics } from '../../shared/data/mutations';
import type { Topic } from '../../shared/data/topics';
import { markdownAdf } from '../../shared/markdown-adf';
import { adfToEditor, editorToAdf } from '../../shared/rich-text';
import type { AppContext } from '../core/context';
import type { Mutations, RecordUndo } from '../data/mutations';
import type { Queries } from '../data/queries';
import { gatherIssueContext } from './context';
import type { FromWorker, StartWorker, ToWorker } from './protocol';

/** A run still going after this long is stopped. */
const RUN_LIMIT = 10 * 60_000;

/** How long a stopped worker has to kill its git and ripgrep and exit. */
const STOP_GRACE_MS = 2000;

/** Finished runs kept in the store; older ones are dropped. */
const KEEP_FINISHED = 20;

/** A run that can't start, with why in words for the user (and what fixes it). */
class RunError extends Error {
  constructor(
    message: string,
    readonly reason?: AssistantRun['reason'],
  ) {
    super(message);
  }
}

/** What the runner needs from the data layer: the issue, and posting a draft. */
export interface RunnerDeps {
  queries: Queries;
  mutations: Mutations;
  /** The undo stack's `record` (features/undo.ts). */
  record: RecordUndo;
  /** Tells every window the topics changed. */
  changed: (topics: Topic[]) => void;
}

/**
 * Assistant runs: `assistant.run`, `assistant.cancel`, `assistant.dismiss`,
 * `assistant.post`, and store `assistant.runs`. The agent itself runs in a
 * utility process.
 */
export function registerAssistantRunner(context: AppContext, deps: RunnerDeps) {
  const { commands, stores, secrets } = context;
  stores.define('assistant.runs', {});
  // Each running run's worker and its time limit.
  const workers = new Map<
    string,
    { child: UtilityProcess; timer: NodeJS.Timeout }
  >();

  const runs = () => stores.get('assistant.runs');
  const update = (id: string, change: (run: AssistantRun) => AssistantRun) => {
    const run = runs()[id];
    if (run) stores.set('assistant.runs', { ...runs(), [id]: change(run) });
  };
  // Asks the worker to stop (it kills its git and ripgrep, then exits);
  // killed outright if it hasn't after a grace period.
  const stop = (child: UtilityProcess) => {
    const kill = setTimeout(() => child.kill(), STOP_GRACE_MS);
    child.once('exit', () => clearTimeout(kill));
    try {
      child.postMessage({ type: 'stop' } satisfies ToWorker);
    } catch {
      clearTimeout(kill);
      child.kill();
    }
  };
  // Drops the oldest finished runs past KEEP_FINISHED; running ones stay.
  const prune = (all: Record<string, AssistantRun>) => {
    const finished = Object.values(all)
      .filter((run) => run.state !== 'running')
      .sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt));
    if (finished.length <= KEEP_FINISHED) return all;
    const kept = { ...all };
    for (const run of finished.slice(KEEP_FINISHED)) delete kept[run.id];
    return kept;
  };
  // Ends a running run once (later messages and exits are ignored).
  const finish = (id: string, change: Partial<AssistantRun>) => {
    const worker = workers.get(id);
    if (worker) {
      workers.delete(id);
      clearTimeout(worker.timer);
      stop(worker.child);
    }
    const run = runs()[id];
    if (run?.state !== 'running') return;
    stores.set(
      'assistant.runs',
      prune({ ...runs(), [id]: { ...run, ...change, endedAt: Date.now() } }),
    );
  };

  // Everything the worker needs, or why the run can't start.
  const prepare = (key: string, job: AssistantJob): StartWorker => {
    const prefs = stores.get('app.preferences');
    const settings = prefs.assistant;
    if (settings.provider === 'off' || !settings.model.trim()) {
      throw new RunError('Choose a model in Settings › Model.', 'no-model');
    }
    const apiKey = secrets.get('assistant.apiKey') ?? undefined;
    const endpoint = endpointUrl(settings.baseUrl, '', apiKey !== undefined);
    if ('error' in endpoint) throw new RunError(endpoint.error);
    const issue = gatherIssueContext(deps.queries, key);
    if (!issue) throw new RunError(`${key} isn't in Relay yet. Open it first.`);
    const project = key.split('-')[0];
    const repo = prefs.repos[project];
    if (!repo) {
      throw new RunError(
        `No repository linked for ${project}. Link one in Settings › Model › Repositories.`,
        'no-repo',
      );
    }
    return {
      type: 'start',
      job,
      issue,
      repo,
      endpoint: {
        baseUrl: settings.baseUrl.trim(),
        model: settings.model.trim(),
        apiKey,
      },
    };
  };

  const start = (id: string, message: StartWorker) => {
    const startedAt = runs()[id].startedAt;
    const { model } = message.endpoint;
    const child = utilityProcess.fork(
      path.join(__dirname, 'assistant-worker.cjs'),
      [],
      { serviceName: 'Relay Assistant' },
    );
    const timer = setTimeout(
      () =>
        finish(id, { state: 'failed', error: 'The Assistant took too long.' }),
      RUN_LIMIT,
    );
    workers.set(id, { child, timer });
    child.on('message', (reply: FromWorker) => {
      if (!workers.has(id)) return;
      switch (reply.type) {
        case 'step':
          update(id, (run) => ({ ...run, steps: [...run.steps, reply.text] }));
          break;
        case 'done':
          finish(id, {
            state: 'done',
            text: reply.text,
            basis: {
              branch: reply.branch,
              files: reply.files,
              model,
              ms: Date.now() - startedAt,
            },
          });
          break;
        case 'failed':
          finish(id, { state: 'failed', error: reply.error });
          break;
      }
    });
    child.on('exit', () => {
      finish(id, {
        state: 'failed',
        error: 'The Assistant stopped unexpectedly.',
      });
    });
    child.postMessage(message);
  };

  commands.handle('assistant.run', ({ key, job }) => {
    // The same draft already in the works: show that one.
    const running = Object.values(runs()).find(
      (run) =>
        run.issueKey === key && run.job === job && run.state === 'running',
    );
    if (running) return { runId: running.id };
    const id = randomUUID();
    stores.set('assistant.runs', {
      ...runs(),
      [id]: {
        id,
        issueKey: key,
        job,
        state: 'running',
        startedAt: Date.now(),
        steps: [],
      },
    });
    try {
      start(id, prepare(key, job));
    } catch (error) {
      finish(id, {
        state: 'failed',
        error:
          error instanceof RunError
            ? error.message
            : "The Assistant couldn't start.",
        reason: error instanceof RunError ? error.reason : undefined,
      });
      if (!(error instanceof RunError)) console.error(error);
    }
    return { runId: id };
  });

  commands.handle('assistant.cancel', ({ runId }) => {
    finish(runId, { state: 'cancelled' });
  });

  const forget = (runId: string) => {
    const { [runId]: _dismissed, ...rest } = runs();
    stores.set('assistant.runs', rest);
  };

  commands.handle('assistant.dismiss', ({ runId }) => {
    finish(runId, { state: 'cancelled' });
    forget(runId);
  });

  // The comment and the run's dismissal are one undo step, so undoing the
  // post brings the draft back instead of losing it.
  commands.handle('assistant.post', ({ runId }, { window }) => {
    const run = runs()[runId];
    // Already posted or discarded (two views of the issue asked at once).
    if (!run) return;
    if (run.state !== 'done' || !run.text?.trim()) {
      throw new Error('There’s no draft to post.');
    }
    // Converted as the composer converts its text, then sent the same way.
    const params = {
      key: run.issueKey,
      body: editorToAdf(adfToEditor(markdownAdf(run.text))),
    };
    const touched = mutationTopics('issueCommentAdd', params);
    const comment = deps.mutations.issueCommentAdd;
    const plan = window ? comment.undoable?.(params) : null;
    if (plan) {
      deps.record(
        {
          ...plan,
          capture: () => {
            const revertComment = plan.capture();
            return () => {
              revertComment();
              if (!runs()[runId]) {
                stores.set('assistant.runs', { ...runs(), [runId]: run });
              }
            };
          },
          apply: () => {
            plan.apply();
            forget(runId);
          },
        },
        touched,
      );
    } else {
      comment.run(params);
      forget(runId);
    }
    deps.changed(touched);
  });
}
