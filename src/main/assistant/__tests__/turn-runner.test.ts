// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { McpCaller, McpToolDef } from '../../mcp/types';
import { tool } from '../../mcp/tools/shared';
import { z } from 'zod';
import { chatHarness, flush, MockSkill, repository } from './harness';

const general = (h: ReturnType<typeof chatHarness>, text: string) =>
  h.asks.start({ text });

describe('the queue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs turns one at a time, in the order asked', async () => {
    const h = chatHarness();
    const { conversationId, turnId } = general(h, 'First');
    const second = h.asks.send({ conversationId, text: 'Second' }).turnId;
    expect(h.turn(turnId!).state).toBe('queued');

    await flush();
    expect(h.workers).toHaveLength(1);
    expect(h.worker().turn.request).toBe('First');
    expect(h.worker().turn.history).toEqual([]);
    expect(h.turn(turnId!).state).toBe('running');
    expect(h.turn(second).state).toBe('queued');

    h.worker().answer('One');
    await flush();
    expect(h.turn(turnId!).state).toBe('done');
    await flush();

    expect(h.workers).toHaveLength(2);
    expect(h.worker().turn.request).toBe('Second');
    expect(h.worker().turn.history).toEqual([
      { role: 'user', text: 'First' },
      { role: 'assistant', text: 'One' },
    ]);
    h.worker().answer('Two');
    await flush();
    expect(
      h.repo.messages(conversationId).map((m) => [m.role, m.text]),
    ).toEqual([
      ['user', 'First'],
      ['user', 'Second'],
      ['assistant', 'One'],
      ['assistant', 'Two'],
    ]);
  });

  it('leaves a request still queued out of the running turn’s history', async () => {
    const h = chatHarness();
    const { conversationId } = general(h, 'First');
    await flush();
    h.asks.send({ conversationId, text: 'Second' });
    const third = h.asks.send({ conversationId, text: 'Third' }).turnId;
    h.worker().answer('One');
    await flush();
    expect(h.worker().turn.request).toBe('Second');
    expect(h.worker().turn.history.map((m) => 'text' in m && m.text)).toEqual([
      'First',
      'One',
    ]);
    expect(h.turn(third).state).toBe('queued');
  });

  it('puts the user’s question before queued rule turns', async () => {
    const h = chatHarness();
    h.issue('NW-1');
    h.skills.push(MockSkill());
    const running = general(h, 'Running');
    await flush();
    h.asks.runSkill({
      skillId: 'skill-1',
      issueKey: 'NW-1',
      origin: { kind: 'rule', ruleId: 'r1' },
    });
    const { conversationId } = general(h, 'Mine');
    expect(running.turnId).toBeDefined();

    h.worker().answer('Done');
    await flush();
    expect(h.worker().turn.request).toBe('Mine');
    expect(h.worker().turn.issueKey).toBeNull();
    h.asks.send({ conversationId, text: 'Later' });
    h.worker().answer('Done');
    await flush();
    expect(h.worker().turn.request).toBe('Later');
  });

  it('stops a running turn, writes nothing, and starts the next', async () => {
    const h = chatHarness();
    const first = general(h, 'Stop me');
    const other = general(h, 'Next');
    await flush();
    const worker = h.worker();

    h.runner.stopConversation(first.conversationId);

    expect(h.turn(first.turnId!).state).toBe('cancelled');
    // Its turn cancelled, then its worker stopped.
    expect(worker.cancelled).toBe(true);
    expect(worker.stopped).toBe(true);
    expect(h.repo.messages(first.conversationId)).toHaveLength(1);
    await flush();
    expect(h.worker().turn.request).toBe('Next');
    expect(h.turn(other.turnId!).state).toBe('running');
  });

  it('kills a stopped worker that hasn’t exited after its grace, not one that has', async () => {
    const h = chatHarness();
    const slow = general(h, 'Slow');
    await flush();
    const stubborn = h.worker();
    h.runner.stopConversation(slow.conversationId);
    await vi.advanceTimersByTimeAsync(1999);
    expect(stubborn.killed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(stubborn.killed).toBe(true);

    const quick = general(h, 'Quick');
    await flush();
    const polite = h.worker();
    h.runner.stopConversation(quick.conversationId);
    polite.exit();
    await vi.advanceTimersByTimeAsync(5000);
    expect(polite.killed).toBe(false);
  });

  it('drops a queued turn on stop, and it never runs', async () => {
    const h = chatHarness();
    general(h, 'Running');
    const queued = general(h, 'Queued');
    await flush();
    h.runner.stopConversation(queued.conversationId);
    expect(h.turn(queued.turnId!).state).toBe('cancelled');
    h.worker().answer('Done');
    await flush();
    expect(h.workers).toHaveLength(1);
  });

  it('stops a turn when its conversation is deleted', async () => {
    const h = chatHarness();
    const { conversationId, turnId } = general(h, 'Delete me');
    await flush();
    h.repo.remove([conversationId]);
    expect(h.turn(turnId!).state).toBe('cancelled');
    expect(h.worker().stopped).toBe(true);
  });

  it('fails a turn still going after ten minutes, saying so', async () => {
    const h = chatHarness();
    const { conversationId, turnId } = general(h, 'Long');
    await flush();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(h.turn(turnId!).state).toBe('failed');
    // The worker was told to stop it, as Stop does.
    expect(h.worker().cancelled).toBe(true);
    const answer = h.repo.messages(conversationId).at(-1)!;
    expect(answer.error).toBe('The Assistant took too long.');
    expect(h.turn(turnId!).messageId).toBe(answer.id);
  });

  it('fails a turn whose worker dies, and leaves the failure out of later history', async () => {
    const h = chatHarness();
    const { conversationId, turnId } = general(h, 'Crash');
    await flush();
    h.worker().exit();
    expect(h.turn(turnId!).error).toBe('The Assistant stopped unexpectedly.');

    h.asks.send({ conversationId, text: 'Again' });
    await flush();
    expect(h.worker().turn.history).toEqual([{ role: 'user', text: 'Crash' }]);
  });

  it('fails when the worker can’t start, and the next turn still runs', async () => {
    const h = chatHarness();
    h.box.forkFails = true;
    const failed = general(h, 'No process');
    await flush();
    expect(h.turn(failed.turnId!).error).toBe('The Assistant couldn’t start.');

    h.box.forkFails = false;
    general(h, 'Fine');
    await flush();
    expect(h.worker().turn.request).toBe('Fine');
  });

  it('fails a turn with no model, saying what fixes it', async () => {
    const h = chatHarness({
      assistant: { provider: 'off', baseUrl: '', model: '' },
    });
    const { conversationId, turnId } = general(h, 'Hello');
    await flush();
    expect(h.workers).toHaveLength(0);
    expect(h.turn(turnId!)).toMatchObject({
      state: 'failed',
      reason: 'no-model',
    });
    expect(h.repo.messages(conversationId).at(-1)).toMatchObject({
      error: 'Choose a model in Settings › Model.',
      reason: 'no-model',
    });
  });

  it('runs on a tag the app doesn’t hold, telling the model to read it', async () => {
    const h = chatHarness();
    h.asks.start({ tags: ['NW-9'], text: 'Hello' });
    await flush();
    expect(h.worker().turn.issueKey).toBe('NW-9');
    expect(h.worker().turn.instructions).toMatch(
      /# Tagged, not in Relay\nNW-9/,
    );
  });

  it('keeps what the worker reports on the turn, and stores it with the answer', async () => {
    const h = chatHarness();
    const { conversationId, turnId } = general(h, 'Look');
    await flush();
    const worker = h.worker();
    worker.say({ type: 'step', text: 'Reading' });
    worker.say({ type: 'delta', text: 'Thin' });
    worker.say({ type: 'delta', text: 'king' });
    worker.say({ type: 'delta', text: 'Answer', reset: true });
    await vi.advanceTimersByTimeAsync(250);
    worker.say({
      type: 'call',
      id: 'c1',
      name: 'search',
      label: 'Searching',
      input: { q: 'a' },
    });
    worker.say({ type: 'callEnd', id: 'c1', output: 'hit', ms: 5 });

    const turn = h.turn(turnId!);
    expect(turn.steps).toEqual(['Reading']);
    expect(turn.text).toBe('Answer');
    expect(turn.calls?.[0]).toMatchObject({ at: 250, output: 'hit', ms: 5 });

    worker.answer('Answer', {
      toolCalls: [
        { id: 'c1', name: 'search', input: { q: 'a' }, output: 'hit', ms: 5 },
      ],
      repos: [{ name: 'web', branch: 'nw-1' }],
      modelCalls: 2,
    });
    await flush();

    const [, tool, answer] = h.repo.messages(conversationId);
    expect(tool).toMatchObject({
      role: 'tool',
      text: 'hit',
      tool: { name: 'search', ms: 5, at: 250 },
    });
    expect(answer.steps).toEqual(['Reading']);
    expect(answer.basis).toMatchObject({
      branch: 'nw-1',
      model: 'local-model',
      modelCalls: 2,
    });
    expect(h.turn(turnId!).messageId).toBe(answer.id);
  });

  it('answers the worker’s tool calls, checked against the tool’s schema', async () => {
    const h = chatHarness();
    const run = vi.fn(async (args: { limit: number }, _caller: McpCaller) => ({
      ok: true as const,
      data: { echoed: args.limit },
    }));
    // Checked by the tool, as for an MCP client: one sentence for a misfit.
    h.tools.push(
      tool({
        name: 'get_issue',
        description: 'Reads',
        effect: 'read',
        input: { limit: z.number().default(3) },
        run,
      }),
    );
    general(h, 'Use a tool');
    await flush();
    const worker = h.worker();
    const toolResults = () =>
      worker.sent.filter((m) => m.type === 'toolAnswer');

    worker.say({ type: 'tool', callId: '1', name: 'get_issue', input: {} });
    worker.say({ type: 'tool', callId: '2', name: 'nope', input: {} });
    worker.say({
      type: 'tool',
      callId: '3',
      name: 'get_issue',
      input: { limit: 'many' },
    });
    await flush();

    expect(toolResults()).toEqual([
      { type: 'toolAnswer', callId: '2', text: 'There is no tool named nope.' },
      {
        type: 'toolAnswer',
        callId: '3',
        text: "Error: The arguments don't fit get_issue: limit: Invalid input: expected number, received string.",
      },
      { type: 'toolAnswer', callId: '1', text: '{"echoed":3}' },
    ]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][1].client.id).toBe('relay-assistant');
  });

  it('offers MCP’s rule tools and names only the tools it offers', async () => {
    const h = chatHarness();
    let jql = false;
    const stub = (name: string, more: Partial<McpToolDef> = {}) =>
      h.tools.push({
        name,
        description: name,
        mode: 'read',
        input: {},
        run: async () => ({ ok: true, data: null }),
        ...more,
      });
    stub('get_issue');
    stub('search_jira', { available: () => jql });
    stub('draft_rule');
    stub('preview_rules');
    stub('save_rule', { mode: 'setup' });
    general(h, 'First');
    await flush();
    const names = () => h.worker().turn.dataTools.map((tool) => tool.name);
    // Its changes too: the chat asks before each (docs/assistant.md › Approvals).
    expect(names()).toEqual([
      'get_issue',
      'draft_rule',
      'preview_rules',
      'save_rule',
    ]);
    expect(h.worker().turn.instructions).not.toContain('search_jira');

    h.worker().answer('One');
    await flush();
    jql = true;
    general(h, 'Second');
    await flush();
    expect(names()).toEqual([
      'get_issue',
      'search_jira',
      'draft_rule',
      'preview_rules',
      'save_rule',
    ]);
    expect(h.worker().turn.instructions).toContain('search_jira');
  });

  it('puts the rule card propose_rule made on the turn’s answer', async () => {
    const h = chatHarness();
    const { conversationId } = general(h, 'Make a rule');
    await flush();
    const proposal = { rule: { id: 'r1' }, state: 'proposed' } as never;
    h.box.propose(proposal);
    h.worker().answer('Here it is');
    await flush();
    expect(h.repo.messages(conversationId).at(-1)?.rule).toEqual(proposal);
  });

  it('asks nothing when no repository is linked', async () => {
    const h = chatHarness();
    general(h, 'Plain');
    await flush();
    expect(h.worker().turn.code).toBeNull();
    expect(h.worker().turn.maxSteps).toBe(5);
  });

  it('reads linked repositories for a plain question', async () => {
    const h = chatHarness({ repositories: [repository('web')] });
    general(h, 'Code');
    await flush();
    expect(h.worker().turn.code?.repos.map((r) => r.id)).toEqual(['web']);
    expect(h.worker().turn.maxSteps).toBe(8);
  });
});
