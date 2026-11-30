import { vi } from 'vitest';
import { onWritten } from '../../db/tables';
import type { AssistantTurn } from '../../../shared/assistant';
import type { MessageRule } from '../../../shared/conversations';
import type { Skill } from '../../../shared/skills';
import type { IssueRichField } from '../../../shared/rich-fields';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import { testDatabase } from '../../../test/db';
import { MockIssueDetails } from '../../../test/mocks/issue-models.mock';
import { MockIssue } from '../../../test/mocks/models.mock';
import type { Mutations, RecordUndo } from '../../data/mutations';
import type { Revert } from '../../data/undo';
import type { McpToolDef } from '../../mcp/types';
import { createConversationEngine } from '../conversation-engine';
import { processEnd, type ChannelPort } from '../../core/channel';
import {
  ASSISTANT_CHANNEL,
  type StartTurn,
  type ToolAnswer,
  type TurnEnding,
  type TurnProgress,
} from '../protocol';
import type { TurnQueries } from '../turn-request';
import type { TurnWorker } from '../turn-runner';

/** What main asked or told the worker, or answered it, in the order it came. */
type Heard =
  | ({ type: 'turn' } & StartTurn)
  | { type: 'cancel' }
  | { type: 'stop' }
  | ({ type: 'toolAnswer'; callId: string } & ToolAnswer);

/** What the test has the worker say: progress, an ending, or a data tool to run. */
type Said =
  | TurnProgress
  | TurnEnding
  | { type: 'tool'; callId: string; name: string; input: unknown };

/**
 * The model's end of a turn: the test says what it answers. Main talks to
 * it on the real channel; its own end is the worker's (`processEnd`).
 */
export class FakeWorker implements TurnWorker {
  sent: Heard[] = [];
  killed = false;
  /** Whether `postMessage` throws: the worker is gone. */
  gone = false;
  private toMain: ((message: unknown) => void)[] = [];
  private toWorker: ((message: unknown, ports: unknown[]) => void)[] = [];
  private exits: (() => void)[] = [];
  /** The running turn's answer, once the test says how it ended. */
  private ending: ((ending: TurnEnding) => void) | null = null;
  private main = processEnd(
    ASSISTANT_CHANNEL,
    {
      send: (message) => this.toMain.forEach((hear) => hear(message)),
      listen: (hear) => void this.toWorker.push(hear),
    } satisfies ChannelPort,
    {
      turn: (turn, { signal }) => {
        this.sent.push({ type: 'turn', ...turn });
        signal.addEventListener('abort', () =>
          this.sent.push({ type: 'cancel' }),
        );
        return new Promise<TurnEnding>((resolve) => {
          this.ending = resolve;
        });
      },
    },
    { stop: () => void this.sent.push({ type: 'stop' }) },
  );

  on(event: 'message', listener: (message: unknown) => void): void;
  on(event: 'exit', listener: () => void): void;
  on(event: string, listener: (message: unknown) => void) {
    if (event === 'message') this.toMain.push(listener);
    else this.exits.push(listener as () => void);
  }
  once(_event: 'exit', listener: () => void) {
    this.exits.push(listener);
  }
  postMessage(message: unknown) {
    if (this.gone) throw new Error('gone');
    for (const hear of this.toWorker) hear(message, []);
  }
  kill() {
    this.killed = true;
  }

  /** The turn it runs now: a kept worker runs several, one after another. */
  get turn() {
    return this.sent.findLast(
      (m): m is Extract<Heard, { type: 'turn' }> => m.type === 'turn',
    )!;
  }
  get stopped() {
    return this.sent.some((m) => m.type === 'stop');
  }
  /** Main cancelled the turn it was running (Stop, its time limit). */
  get cancelled() {
    return this.sent.some((m) => m.type === 'cancel');
  }
  say(said: Said) {
    if (said.type === 'tool') {
      const { callId, name, input } = said;
      void this.main.request('tool', { name, input }).then(
        (answer) => this.sent.push({ type: 'toolAnswer', callId, ...answer }),
        () => undefined,
      );
    } else if (['step', 'delta', 'call', 'callEnd'].includes(said.type))
      this.main.tell('progress', said as TurnProgress);
    else {
      // The turn's answer: main hears it once its promise settles (`flush`).
      this.ending?.(said as TurnEnding);
      this.ending = null;
    }
  }
  exit() {
    for (const listener of this.exits) listener();
  }
  answer(
    text: string,
    more: Partial<Extract<TurnEnding, { type: 'done' }>> = {},
  ) {
    this.say({
      type: 'done',
      text,
      files: [],
      repos: [],
      commits: [],
      changed: [],
      toolCalls: [],
      toolMs: 0,
      modelCalls: 1,
      ...more,
    });
  }
}

export const repository = (id: string) => ({
  id,
  name: id,
  path: `/code/${id}`,
});

export function MockSkill(overrides: Partial<Skill> = {}): Skill {
  return {
    id: 'skill-1',
    name: 'Testing instructions',
    icon: 'sparkle',
    prompt: 'Write testing instructions.',
    reads: ['issue'],
    target: { kind: 'comment' },
    scope: 'issue',
    updatedAt: 1,
    ...overrides,
  };
}

export const RICH_FIELD: IssueRichField = {
  id: 'customfield_1',
  name: 'Testing instructions',
  text: null,
  adf: null,
};

/** Lets queued turns start and ended ones hand over. Needs fake timers. */
export const flush = () => vi.advanceTimersByTimeAsync(0);

/** A fake undo stack that runs plans as features/undo.ts does. */
function fakeUndo() {
  const undos: Revert[] = [];
  const labels: string[] = [];
  const record: RecordUndo = (plan) => {
    labels.push(plan.label);
    const revert = plan.capture();
    plan.apply();
    undos.push(revert);
  };
  return { record, labels, undo: () => undos.pop()?.() };
}

/**
 * The whole of conversations on a real schema: only the worker, Jira's
 * writes and the query layer's issue reads are stand-ins.
 */
export function chatHarness(preferences: Partial<Preferences> = {}) {
  const db = testDatabase();
  let prefs: Preferences = {
    ...DEFAULT_PREFERENCES,
    assistant: {
      provider: 'openai-compatible',
      baseUrl: 'http://localhost:1234/v1',
      model: 'local-model',
    },
    ...preferences,
  };
  let turns: Record<string, AssistantTurn> = {};
  const workers: FakeWorker[] = [];
  // What each committed write wrote, by table.
  const changes: string[][] = [];
  onWritten(db, null, (tables) => void changes.push(tables));
  const written: { mutation: string; params: unknown }[] = [];
  const skills: Skill[] = [];
  const fields: IssueRichField[] = [];
  const tools: McpToolDef[] = [];
  const ruleTools: McpToolDef[] = [];
  const issues = new Map<string, ReturnType<typeof MockIssueDetails>>();
  const undo = fakeUndo();
  const box: {
    propose: (proposal: MessageRule) => void;
    forkFails: boolean;
    linked: { id: string } | null;
    /** Built-in models downloaded, by id: their files. */
    builtinFiles: Record<string, string>;
  } = {
    propose: () => undefined,
    forkFails: false,
    linked: null,
    builtinFiles: {},
  };

  const issue = (key: string, type = 'Task') =>
    issues.set(
      key,
      MockIssueDetails({
        issue: MockIssue({
          key,
          type,
          projectKey: key.split('-')[0],
          epic: undefined,
          parent: undefined,
        }),
        comments: [],
        description: 'What it is about',
      }),
    );

  const queries = {
    skills: () => ({ data: skills }),
    issueDetails: ({ key }: { key: string }) => ({
      data: issues.get(key) ?? null,
    }),
    issueRichFields: () => ({ data: fields }),
    rules: () => ({ data: { rules: [], runs: [] } }),
    ruleRuns: () => ({ data: { items: [], more: false } }),
  } as unknown as TurnQueries;

  const write = (mutation: string) => ({
    run: (params: unknown) => written.push({ mutation, params }),
    undoable: (params: unknown) => ({
      label: 'write',
      done: 'written',
      capture: () => () => {
        written.splice(
          written.findIndex((entry) => entry.params === params),
          1,
        );
      },
      apply: () => written.push({ mutation, params }),
    }),
  });

  const engine = createConversationEngine({
    db,
    queries,
    mutations: {
      issueCommentAdd: write('issueCommentAdd'),
      issueSetField: write('issueSetField'),
    } as unknown as Mutations,
    record: undo.record,
    mcpTools: { tools: () => tools },
    turnsCell: {
      get: () => turns,
      set: (next) => {
        turns = next;
      },
    },
    prefs: () => prefs,
    apiKey: () => undefined,
    builtinFile: (id) => box.builtinFiles[id],
    fork: () => {
      if (box.forkFails) throw new Error('no process');
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
    ruleTools: (propose) => {
      box.propose = propose;
      return ruleTools;
    },
    setProjectRepos: async (projectRepos) => {
      prefs = { ...prefs, projectRepos };
    },
    linkRepository: async () => box.linked,
  });

  return {
    ...engine,
    db,
    box,
    workers,
    changes,
    written,
    skills,
    fields,
    tools,
    issue,
    undo,
    prefs: () => prefs,
    setPrefs: (change: Partial<Preferences>) => {
      prefs = { ...prefs, ...change };
    },
    turn: (id: string) => turns[id],
    /** The worker running now. */
    worker: () => workers[workers.length - 1],
  };
}

export type ChatHarness = ReturnType<typeof chatHarness>;
