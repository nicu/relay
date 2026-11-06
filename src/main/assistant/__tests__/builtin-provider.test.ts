// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assistantSetUp } from '../../../shared/assistant';
import {
  absentDownload,
  BUILTIN_MODELS,
  builtinModel,
  modelDownloadActions,
  modelDownloadLine,
} from '../../../shared/builtin-models';
import { privacyNote, withProvider } from '../../../shared/settings-rows';
import { chatHarness, flush, MockRecipe } from './harness';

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
    h.recipes.push(MockRecipe());
    h.asks.runRecipe({ recipeId: 'recipe-1', issueKey: 'NW-1' });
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
    // The rest of the turn is what any provider gets.
    expect(turn.request).toContain('Write testing instructions.');
    expect(turn.instructions).toContain('NW-1');
  });

  it('offers tools to a model that calls them for questions, not for an issue’s recipe', async () => {
    const h = chatHarness({
      assistant: { provider: 'builtin', baseUrl: '', model: 'gemma-4-e2b-it' },
    });
    h.box.builtinFiles['gemma-4-e2b-it'] = '/models/gemma-4.gguf';
    h.issue('NW-1');
    h.recipes.push(MockRecipe());
    h.asks.runRecipe({ recipeId: 'recipe-1', issueKey: 'NW-1' });
    await flush();
    expect(h.worker().turn.endpoint.builtin?.tools).toBe(false);
    h.worker().answer('Done.');
    await flush();

    h.asks.start({ text: 'What is the status of NW-9?' });
    await flush();
    expect(h.worker().turn.endpoint.builtin?.tools).toBe(true);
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

  it('pins every model to a commit, a size and a checksum', () => {
    for (const model of BUILTIN_MODELS) {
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
