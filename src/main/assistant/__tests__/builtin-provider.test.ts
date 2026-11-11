// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assistantSetUp } from '../../../shared/assistant';
import {
  absentDownload,
  BUILTIN_MODELS,
  CATALOG_MODELS,
  builtinModel,
  builtinPrefetch,
  lastWorkday,
  modelDownloadActions,
  modelDownloadLine,
} from '../../../shared/builtin-models';
import { privacyNote, withProvider } from '../../../shared/settings-rows';
import { chatHarness, flush, MockSkill, repository } from './harness';

const BUILTIN = {
  assistant: {
    provider: 'builtin' as const,
    baseUrl: '',
    model: 'gemma-3-4b-it',
  },
};

describe('the Built-in provider’s turns', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs in the worker with the downloaded file, as the other providers do', async () => {
    const h = chatHarness(BUILTIN);
    h.box.builtinFiles['gemma-3-4b-it'] = '/models/gemma-3-4b-it-Q4_K_M.gguf';
    h.issue('NW-1');
    h.skills.push(MockSkill());
    h.asks.runSkill({ skillId: 'skill-1', issueKey: 'NW-1' });
    await flush();
    const turn = h.worker().turn;
    expect(turn.endpoint).toEqual({
      api: 'builtin',
      baseUrl: '',
      model: 'gemma-3-4b-it',
      builtin: {
        file: '/models/gemma-3-4b-it-Q4_K_M.gguf',
        label: 'Gemma 3 4B',
        contextSize: 16_384,
        tools: false,
      },
    });
    // A short prompt; the issue just before what is asked, which is last.
    expect(turn.instructions).not.toContain('rules_draft');
    expect(turn.instructions.length).toBeLessThan(1500);
    expect(turn.request).toMatch(
      /^# Issue NW-1[\s\S]*---\n\nWrite testing instructions\./,
    );
    expect(turn.prefetch).toEqual([]);
  });

  it('reads first what a general skill needs, and an issue Relay doesn’t hold', async () => {
    const h = chatHarness(BUILTIN);
    h.box.builtinFiles['gemma-3-4b-it'] = '/models/gemma-3-4b.gguf';
    h.skills.push(
      MockSkill({ id: 'standup', scope: 'general', reads: ['issue'] }),
    );
    h.asks.runSkill({ skillId: 'standup' });
    await flush();
    expect(h.worker().turn.prefetch?.map((fetch) => fetch.name)).toEqual([
      'get_activity',
      'list_issues',
    ]);
    h.worker().answer('Notes.');
    await flush();

    h.asks.start({ tags: ['NW-9'], text: 'Where is #NW-9?' });
    await flush();
    expect(h.worker().turn.prefetch).toEqual([
      { name: 'get_issue', input: { key: 'NW-9' }, label: 'Issue NW-9' },
    ]);
  });

  it('offers tools to a model that calls them for questions, not for an issue’s skill', async () => {
    const h = chatHarness({
      assistant: { provider: 'builtin', baseUrl: '', model: 'gemma-4-e2b-it' },
    });
    h.box.builtinFiles['gemma-4-e2b-it'] = '/models/gemma-4.gguf';
    h.issue('NW-1');
    h.skills.push(MockSkill());
    h.asks.runSkill({ skillId: 'skill-1', issueKey: 'NW-1' });
    await flush();
    expect(h.worker().turn.endpoint.builtin?.tools).toBe(false);
    h.worker().answer('Done.');
    await flush();

    h.asks.start({ text: 'What is the status of NW-9?' });
    await flush();
    expect(h.worker().turn.endpoint.builtin?.tools).toBe(true);
  });

  it('tells a model with tools about the code tools when it reads repositories', async () => {
    const h = chatHarness({
      assistant: { provider: 'builtin', baseUrl: '', model: 'gemma-4-e2b-it' },
      repositories: [repository('relay')],
    });
    h.box.builtinFiles['gemma-4-e2b-it'] = '/models/gemma-4.gguf';
    h.asks.start({ text: 'Where is the collapse button drawn?' });
    await flush();
    const turn = h.worker().turn;
    expect(turn.code?.repos.map((r) => r.id)).toEqual(['relay']);
    expect(turn.instructions).toContain(
      'Code tools read the linked repositories',
    );
  });

  it('fails until the model is downloaded, saying what fixes it', async () => {
    const h = chatHarness(BUILTIN);
    const { conversationId, turnId } = h.asks.start({ text: 'Hello' });
    await flush();
    expect(h.workers).toHaveLength(0);
    expect(h.turn(turnId!)).toMatchObject({
      state: 'failed',
      reason: 'no-model',
    });
    expect(h.repo.messages(conversationId).at(-1)).toMatchObject({
      error: 'Download Gemma 3 4B in Settings › Model first.',
    });
  });
});

describe('keeping a Built-in model loaded between turns', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const loaded = (minutes: 0 | 2 | 5 | 10 | 30 | 60 = 10) => {
    const h = chatHarness({ ...BUILTIN, builtinKeepLoadedMinutes: minutes });
    h.box.builtinFiles['gemma-3-4b-it'] = '/models/gemma-3-4b.gguf';
    return h;
  };
  const turns = (worker: { sent: { type: string }[] }) =>
    worker.sent.filter((message) => message.type === 'turn').length;

  it('runs the next turn in the same worker, and stops it once idle that long', async () => {
    const h = loaded();
    const { conversationId } = h.asks.start({ text: 'First' });
    await flush();
    h.worker().answer('One.');
    await flush();
    expect(h.worker().stopped).toBe(false);

    h.asks.send({ conversationId, text: 'Second' });
    await flush();
    expect(h.workers).toHaveLength(1);
    expect(turns(h.worker())).toBe(2);
    h.worker().answer('Two.');
    await flush();

    await vi.advanceTimersByTimeAsync(9 * 60_000);
    expect(h.worker().stopped).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.worker().stopped).toBe(true);
  });

  it('unloads after each answer when set to', async () => {
    const h = loaded(0);
    h.asks.start({ text: 'First' });
    await flush();
    h.worker().answer('One.');
    await flush();
    expect(h.worker().stopped).toBe(true);
  });

  it('never keeps a worker whose turn was stopped', async () => {
    const h = loaded();
    const { conversationId } = h.asks.start({ text: 'First' });
    await flush();
    h.runner.stopConversation(conversationId);
    await flush();
    expect(h.workers[0].stopped).toBe(true);
    h.asks.send({ conversationId, text: 'Again' });
    await flush();
    expect(h.workers).toHaveLength(2);
  });

  it('stops the kept worker when another provider’s turn starts', async () => {
    const h = loaded();
    h.asks.start({ text: 'First' });
    await flush();
    h.worker().answer('One.');
    await flush();
    h.setPrefs({
      assistant: {
        provider: 'openai-compatible',
        baseUrl: 'http://localhost:1234/v1',
        model: 'local-model',
      },
    });
    h.asks.start({ text: 'Elsewhere' });
    await flush();
    expect(h.workers[0].stopped).toBe(true);
    expect(h.workers).toHaveLength(2);
  });

  it('forgets a kept worker that exits on its own', async () => {
    const h = loaded();
    const { conversationId } = h.asks.start({ text: 'First' });
    await flush();
    h.worker().answer('One.');
    await flush();
    h.worker().exit();
    h.asks.send({ conversationId, text: 'Second' });
    await flush();
    expect(h.workers).toHaveLength(2);
    expect(h.worker().turn.request).toBe('Second');
  });
});

describe('choosing Built-in in Settings › Model', () => {
  it('starts on the default model, which sets the Assistant up', () => {
    const picked = withProvider(
      { provider: 'off', baseUrl: '', model: '' },
      'builtin',
    );
    expect(picked).toEqual({
      provider: 'builtin',
      baseUrl: '',
      model: 'gemma-4-e2b-it',
    });
    expect(assistantSetUp(picked)).toBe(true);
    expect(privacyNote(picked)).toMatch(/^Nothing: Relay runs the model/);
  });

  it('reads a general skill’s days from the last workday, a week for Weekly summary', () => {
    expect(lastWorkday('2026-11-09')).toBe('2026-11-06'); // Monday → Friday
    expect(lastWorkday('2026-11-06')).toBe('2026-11-05');
    expect(
      builtinPrefetch({
        missing: [],
        skill: { builtIn: 'weekly-summary', scope: 'general' },
        issue: false,
        today: '2026-11-06',
      })[0].input,
    ).toEqual({ from: '2026-10-30', to: '2026-11-07' });
  });

  it('pins every model, embedding models too, to a commit, a size and a checksum', () => {
    expect(CATALOG_MODELS.length).toBeGreaterThan(BUILTIN_MODELS.length);
    for (const model of CATALOG_MODELS) {
      expect(model.url).toMatch(
        /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\//,
      );
      expect(model.url.endsWith(`/${model.file}`)).toBe(true);
      expect(model.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(model.size).toBeGreaterThan(0);
    }
  });

  it('shows the size up front, then progress, and offers what each state allows', () => {
    const model = builtinModel('gemma-3-1b-it')!;
    const absent = absentDownload(model);
    expect(modelDownloadLine(absent).text).toBe('Not downloaded · 769 MB');
    expect(modelDownloadActions(absent).map((a) => a.label)).toEqual([
      'Download',
    ]);

    const half = {
      ...absent,
      state: 'downloading' as const,
      received: model.size / 2,
    };
    expect(modelDownloadLine(half)).toMatchObject({
      text: 'Downloading 50%',
      detail: '384 MB of 769 MB',
    });
    expect(modelDownloadActions(half).map((a) => a.label)).toEqual(['Pause']);

    const paused = { ...half, state: 'paused' as const };
    expect(modelDownloadLine(paused).text).toBe('Paused at 50%');
    expect(modelDownloadActions(paused).map((a) => a.label)).toEqual([
      'Resume',
      'Remove',
    ]);

    const ready = { ...absent, state: 'ready' as const, received: model.size };
    expect(modelDownloadLine(ready)).toMatchObject({
      tone: 'ok',
      text: 'Ready',
    });
    expect(modelDownloadActions(ready).map((a) => a.label)).toEqual(['Remove']);

    const failed = {
      ...half,
      state: 'failed' as const,
      error: 'The download doesn’t match its checksum, so it was removed.',
    };
    expect(modelDownloadLine(failed)).toMatchObject({
      tone: 'bad',
      detail: 'The download doesn’t match its checksum, so it was removed.',
    });
    expect(modelDownloadActions(failed).map((a) => a.label)).toEqual([
      'Try again',
      'Remove',
    ]);

    expect(modelDownloadLine({ ...absent, recorded: true }).detail).toMatch(
      /Demo mode recorded/,
    );
  });
});
