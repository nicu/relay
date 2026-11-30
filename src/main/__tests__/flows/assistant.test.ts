// @vitest-environment node
// An Assistant turn from main's side: asked, a data tool run for it, its
// answer kept in the chat; and Stop, which cancels the turn before its
// worker goes. The test plays the worker (src/test/assistant-worker.ts):
// what the model says. With no window: e2e/flows/epic.spec.ts keeps the
// floating chat and ⌘. on it.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

/**
 * The demo has no model: one set up, as e2e's `assistantOn` does (Settings
 * asks first). The test plays its worker, so the address is never reached.
 */
async function withAssistant() {
  const app = await createTestApp();
  app.approveNextDialog();
  await app.run('settings.set', {
    key: 'assistant',
    value: {
      provider: 'openai-compatible',
      baseUrl: 'http://127.0.0.1:9/v1',
      model: 'demo',
    },
  });
  return app;
}

describe('the Assistant', { timeout: 20_000 }, () => {
  it('runs a turn: its question, a data tool, and its answer in the chat', async () => {
    app = await withAssistant();
    const started = await app.run('assistant.startChat', {
      text: 'What is left on NW-118?',
    });
    await app.settle();
    const worker = app.assistant();
    expect(worker?.turn.request).toBe('What is left on NW-118?');

    // The model reads the issue: main runs the tool, from the local copy.
    worker?.say({
      type: 'tool',
      callId: '1',
      name: 'get_issue',
      input: { key: 'NW-118' },
    });
    await app.settle();
    const answered = worker?.sent.find((heard) => heard.type === 'toolAnswer');
    expect(answered).toMatchObject({ text: expect.stringContaining('NW-118') });

    worker?.say({ type: 'step', text: 'Reading NW-118' });
    worker?.answer('Only its error states are left.');
    await app.settle();
    const chat = await app.read('conversation', {
      id: started!.conversationId,
    });
    expect(chat?.messages.at(-1)).toMatchObject({
      role: 'assistant',
      text: 'Only its error states are left.',
    });
    expect(app.store('assistant.turns')[started!.turnId!]?.state).toBe('done');
  });

  it('stops a turn: the worker is told to cancel it, then stops', async () => {
    app = await withAssistant();
    const started = await app.run('assistant.startChat', {
      text: 'Summarise my week',
    });
    await app.settle();
    const worker = app.assistant();

    await app.run('assistant.stop', {
      conversationId: started!.conversationId,
    });
    await app.settle();
    expect(worker?.cancelled).toBe(true);
    expect(worker?.stopped).toBe(true);
    expect(app.store('assistant.turns')[started!.turnId!]?.state).toBe(
      'cancelled',
    );
  });
});
