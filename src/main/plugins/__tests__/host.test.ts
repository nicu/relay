// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { processEnd, type Asked, type ChannelPort } from '../../core/channel';
import { createPluginHost, type PluginProcess } from '../host';
import { PLUGIN_CHANNEL } from '../protocol';

vi.mock('electron', () => {
  throw new Error('The host needs no Electron.');
});

type Run = (
  input: { command: string; input: unknown },
  asked: Asked,
) => unknown;

/**
 * A fake utility process running the plugin channel's real worker end:
 * `run` answers its commands; it tells what it was loaded with.
 */
function fakeProcess(run: Run = () => null) {
  const toMain: ((message: unknown) => void)[] = [];
  const toWorker: ((message: unknown) => void)[] = [];
  const exits: ((code: number) => void)[] = [];
  const process: PluginProcess & { killed: boolean } = {
    killed: false,
    postMessage: (message) => toWorker.forEach((hear) => hear(message)),
    on: (event: 'message' | 'exit', listener: never) =>
      void (event === 'message' ? toMain : exits).push(listener),
    kill() {
      this.killed = true;
      return true;
    },
  };
  const port: ChannelPort = {
    send: (message) => toMain.forEach((hear) => hear(message)),
    listen: (hear) => void toWorker.push((message) => hear(message, [])),
  };
  const loaded = vi.fn();
  const worker = processEnd(
    PLUGIN_CHANNEL,
    port,
    { run: (input, asked) => run(input as never, asked) },
    { load: loaded },
  );
  return {
    process,
    worker,
    loaded,
    exit: (code: number) => exits.forEach((listener) => listener(code)),
  };
}

const input = { params: null, origin: 'window' as const };

afterEach(() => vi.useRealTimers());

describe('the plugin host', () => {
  it('starts the process on the first command, loads the code, and answers', async () => {
    const fake = fakeProcess(({ command }) => ({ ran: command }));
    const fork = vi.fn(() => fake.process);
    const host = createPluginHost({
      plugin: 'worklogs-csv',
      fork,
      code: () => 'module.exports = {}',
      bridge: vi.fn(),
    });
    await expect(host.run('export', input)).resolves.toEqual({
      ran: 'export',
    });
    expect(fork).toHaveBeenCalledTimes(1);
    expect(fake.loaded).toHaveBeenCalledWith(
      { plugin: 'worklogs-csv', code: 'module.exports = {}' },
      [],
    );
  });

  it('answers the plugin’s calls through the bridge, refusals too', async () => {
    const bridge = vi.fn(async (method: string) => {
      if (method === 'mutate') throw new Error('Export CSV may not write');
      return [{ id: 'w1' }];
    });
    const fake = fakeProcess(async () => {
      const read = await fake.worker.request('call', {
        method: 'query',
        args: ['worklogs', {}],
      });
      const refused = await fake.worker
        .request('call', { method: 'mutate', args: ['x', {}] })
        .catch((error: Error) => error.message);
      return { read, refused };
    });
    const host = createPluginHost({
      plugin: 'worklogs-csv',
      fork: () => fake.process,
      code: () => '',
      bridge,
    });
    await expect(host.run('export', input)).resolves.toEqual({
      read: [{ id: 'w1' }],
      refused: 'Export CSV may not write',
    });
    expect(bridge).toHaveBeenCalledWith('query', ['worklogs', {}]);
  });

  it('fails what’s waiting when the process exits, says so, and starts again after', async () => {
    const first = fakeProcess(() => new Promise(() => {}));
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
    await host.run('export', input);
    expect(fork).toHaveBeenCalledTimes(2);
  });

  it('lets a command run until it ends, however long', async () => {
    vi.useFakeTimers();
    let finish: (value: unknown) => void = () => {};
    const fake = fakeProcess(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const onStopped = vi.fn();
    const host = createPluginHost({
      plugin: 'status-walk',
      fork: () => fake.process,
      code: () => '',
      bridge: vi.fn(),
      onStopped,
    });
    const walking = host.run('export', input);
    // A walk waiting on Jira, or an assistant on its model: no cut-off.
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(fake.process.killed).toBe(false);
    finish('In Construction');
    await expect(walking).resolves.toBe('In Construction');
    expect(onStopped).not.toHaveBeenCalled();
  });

  it('two runs ending together leave one idle timer, cleared by the next run', async () => {
    vi.useFakeTimers();
    const finishes: ((value: unknown) => void)[] = [];
    const fake = fakeProcess(
      () => new Promise((resolve) => void finishes.push(resolve)),
    );
    const host = createPluginHost({
      plugin: 'status-walk',
      fork: () => fake.process,
      code: () => '',
      bridge: vi.fn(),
      idleMs: 1000,
    });
    const first = host.run('export', input);
    const second = host.run('export', input);
    await vi.advanceTimersByTimeAsync(0);
    finishes.forEach((finish) => finish('done'));
    await Promise.all([first, second]);
    void host.run('export', input);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fake.process.killed).toBe(false);
  });

  it('stopping it on purpose, or idle, is no crash', () => {
    const fake = fakeProcess(() => new Promise(() => {}));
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
