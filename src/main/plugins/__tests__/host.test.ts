// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPluginHost, type PluginProcess } from '../host';
import type { FromPluginWorker, ToPluginWorker } from '../protocol';

vi.mock('electron', () => {
  throw new Error('The host needs no Electron.');
});

/** A fake utility process: what the host sent, and answering as the worker. */
function fakeProcess() {
  const sent: ToPluginWorker[] = [];
  const listeners: {
    message: ((message: FromPluginWorker) => void)[];
    exit: ((code: number) => void)[];
  } = { message: [], exit: [] };
  const process: PluginProcess & { killed: boolean } = {
    killed: false,
    postMessage: (message) => void sent.push(message),
    on: (event: 'message' | 'exit', listener: never) =>
      void listeners[event].push(listener),
    kill() {
      this.killed = true;
      return true;
    },
  };
  return {
    process,
    sent,
    reply: (message: FromPluginWorker) =>
      listeners.message.forEach((listener) => listener(message)),
    exit: (code: number) =>
      listeners.exit.forEach((listener) => listener(code)),
  };
}

const input = { params: null, origin: 'window' as const };

afterEach(() => vi.useRealTimers());

describe('the plugin host', () => {
  it('starts the process on the first command, loads the code, and answers', async () => {
    const fake = fakeProcess();
    const fork = vi.fn(() => fake.process);
    const host = createPluginHost({
      plugin: 'worklogs-csv',
      fork,
      code: () => 'module.exports = {}',
      bridge: vi.fn(),
    });
    const done = host.run('export', input);
    expect(fork).toHaveBeenCalledTimes(1);
    expect(fake.sent[0]).toEqual({
      type: 'load',
      plugin: 'worklogs-csv',
      code: 'module.exports = {}',
    });
    expect(fake.sent[1]).toMatchObject({
      type: 'run',
      id: 1,
      command: 'export',
    });
    fake.reply({ type: 'done', id: 1, ok: true, value: { opened: true } });
    await expect(done).resolves.toEqual({ opened: true });
  });

  it('answers the plugin’s calls through the bridge, refusals too', async () => {
    const fake = fakeProcess();
    const bridge = vi.fn(async (method: string) => {
      if (method === 'mutate') throw new Error('Export CSV may not write');
      return [{ id: 'w1' }];
    });
    const host = createPluginHost({
      plugin: 'worklogs-csv',
      fork: () => fake.process,
      code: () => '',
      bridge,
    });
    void host.run('export', input);
    fake.reply({
      type: 'call',
      id: 1,
      method: 'query',
      args: ['worklogs', {}],
    });
    fake.reply({ type: 'call', id: 2, method: 'mutate', args: ['x', {}] });
    await vi.waitFor(() => expect(fake.sent).toHaveLength(4));
    expect(fake.sent[2]).toEqual({
      type: 'answer',
      id: 1,
      ok: true,
      value: [{ id: 'w1' }],
    });
    expect(fake.sent[3]).toEqual({
      type: 'answer',
      id: 2,
      ok: false,
      error: 'Export CSV may not write',
    });
  });

  it('fails what’s waiting when the process exits, says so, and starts again after', async () => {
    const first = fakeProcess();
    const second = fakeProcess();
    const fork = vi
      .fn<() => PluginProcess>()
      .mockReturnValueOnce(first.process)
      .mockReturnValueOnce(second.process);
    const onStopped = vi.fn();
    const host = createPluginHost({
      plugin: 'worklogs-csv',
      fork,
      code: () => '',
      bridge: vi.fn(),
      onStopped,
    });
    const crashed = host.run('export', input);
    first.exit(1);
    await expect(crashed).rejects.toThrow(/stopped unexpectedly \(exit 1\)/);
    expect(onStopped).toHaveBeenCalledWith(
      'worklogs-csv stopped unexpectedly (exit 1)',
    );
    void host.run('export', input);
    expect(fork).toHaveBeenCalledTimes(2);
  });

  it('cuts off a command that never answers, and its process', async () => {
    vi.useFakeTimers();
    const fake = fakeProcess();
    const onStopped = vi.fn();
    const host = createPluginHost({
      plugin: 'worklogs-csv',
      fork: () => fake.process,
      code: () => '',
      bridge: vi.fn(),
      commandMs: 1000,
      onStopped,
    });
    const hung = host.run('export', input);
    const failed = expect(hung).rejects.toThrow(/worklogs-csv stopped/);
    vi.advanceTimersByTime(1000);
    await failed;
    expect(fake.process.killed).toBe(true);
    expect(onStopped).toHaveBeenCalledWith('worklogs-csv took longer than 1s');
  });

  it('stopping it on purpose, or idle, is no crash', () => {
    const fake = fakeProcess();
    const onStopped = vi.fn();
    const host = createPluginHost({
      plugin: 'worklogs-csv',
      fork: () => fake.process,
      code: () => '',
      bridge: vi.fn(),
      onStopped,
    });
    void host.run('export', input).catch(() => {});
    host.stop();
    fake.exit(0);
    expect(onStopped).not.toHaveBeenCalled();
  });
});
