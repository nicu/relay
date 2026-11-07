// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { FromReadWorker, ToReadWorker } from '../protocol';
import { createReadWorker, type ReadProcess } from '../host';
import { DEFAULT_READ_CONTEXT } from '../registry';

vi.mock('electron', () => {
  throw new Error('The read worker’s host must not import electron.');
});

function fakeProcess() {
  const sent: { message: ToReadWorker; transfer?: unknown[] }[] = [];
  const listeners = {
    message: [] as ((m: FromReadWorker) => void)[],
    exit: [] as ((code: number) => void)[],
  };
  const process: ReadProcess & {
    sent: typeof sent;
    exit: (code: number) => void;
    say: (m: FromReadWorker) => void;
  } = {
    sent,
    postMessage: (message, transfer) => sent.push({ message, transfer }),
    on: ((event: 'message' | 'exit', listener: never) => {
      listeners[event].push(listener);
    }) as ReadProcess['on'],
    kill: vi.fn(() => true),
    exit: (code) => listeners.exit.forEach((l) => l(code)),
    say: (m) => listeners.message.forEach((l) => l(m)),
  };
  return process;
}

function setup() {
  const processes: ReturnType<typeof fakeProcess>[] = [];
  const timers: (() => void)[] = [];
  const heard: FromReadWorker[] = [];
  const ready = vi.fn();
  const lost = vi.fn();
  let clock = 0;
  const worker = createReadWorker({
    fork: () => {
      const p = fakeProcess();
      processes.push(p);
      return p;
    },
    file: '/data/relay.db',
    context: DEFAULT_READ_CONTEXT,
    onMessage: (m) => heard.push(m),
    onReady: ready,
    onLost: lost,
    later: (work) => timers.push(work),
    now: () => clock,
  });
  return {
    worker,
    processes,
    timers,
    heard,
    ready,
    lost,
    tick: (ms: number) => (clock += ms),
  };
}

describe('the read worker’s host', () => {
  it('opens the database, hands ports on, and passes the context', () => {
    const { worker, processes, heard, ready } = setup();
    worker.start();
    const [process] = processes;
    expect(process.sent[0].message).toEqual({
      type: 'open',
      file: '/data/relay.db',
      context: DEFAULT_READ_CONTEXT,
    });
    expect(ready).toHaveBeenCalledTimes(1);
    const port = { a: 'port' };
    worker.connect(7, port);
    expect(process.sent[1]).toEqual({
      message: { type: 'port', window: 7 },
      transfer: [port],
    });
    worker.setContext({ keepFor: 1 });
    expect(process.sent[2].message).toEqual({
      type: 'context',
      context: { keepFor: 1 },
    });
    process.say({ type: 'took', query: 'people', ms: 3 });
    expect(heard).toEqual([{ type: 'took', query: 'people', ms: 3 }]);
  });

  it('starts again after an exit, with the latest context', () => {
    const { worker, processes, timers, lost, ready } = setup();
    worker.start();
    worker.setContext({ keepFor: 5 });
    processes[0].exit(1);
    expect(lost).toHaveBeenCalledWith(1, false);
    expect(worker.running()).toBe(false);
    timers.shift()?.();
    expect(processes).toHaveLength(2);
    expect(processes[1].sent[0].message).toMatchObject({
      type: 'open',
      context: { keepFor: 5 },
    });
    expect(ready).toHaveBeenCalledTimes(2);
  });

  it('stays down after exiting again and again, so main answers', () => {
    const { worker, processes, timers, lost, tick } = setup();
    worker.start();
    for (let i = 0; i < 3; i++) {
      processes[processes.length - 1].exit(9);
      tick(1_000);
      timers.shift()?.();
    }
    expect(lost).toHaveBeenLastCalledWith(9, true);
    expect(processes).toHaveLength(3);
    expect(worker.running()).toBe(false);
  });

  it('stops for good when asked', () => {
    const { worker, processes, timers } = setup();
    worker.start();
    worker.stop();
    expect(processes[0].kill).toHaveBeenCalled();
    expect(timers).toEqual([]);
  });
});
