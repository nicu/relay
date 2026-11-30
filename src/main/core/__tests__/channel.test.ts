// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ChannelError,
  defineChannel,
  mainEnd,
  processEnd,
  type ChannelMessage,
  type ChannelPort,
  type Handlers,
} from '../channel';

vi.mock('electron', () => {
  throw new Error('The channel needs no Electron.');
});

const TEST_CHANNEL = defineChannel<
  {
    requests: { lookup(input: { key: string }): { summary: string } };
    events: { context: { keepFor: number } };
  },
  {
    requests: {
      read(input: { query: string }): string[];
      wait(input: null): string;
    };
    events: { took: { ms: number } };
  }
>('test');

type ProcessHandlers = Handlers<
  NonNullable<(typeof TEST_CHANNEL)['sides']>['process']
>;

/** Two ports joined: what one sends, the other hears; every message kept. */
function joined() {
  const sent: ChannelMessage[] = [];
  const ears = {
    main: [] as ((message: unknown, ports: unknown[]) => void)[],
    process: [] as ((message: unknown, ports: unknown[]) => void)[],
  };
  const port = (
    mine: keyof typeof ears,
    theirs: keyof typeof ears,
  ): ChannelPort => ({
    send: (message, transfer) => {
      sent.push(message);
      for (const hear of ears[theirs]) hear(message, transfer ?? []);
    },
    listen: (hear) => void ears[mine].push(hear),
  });
  return {
    sent,
    main: port('main', 'process'),
    process: port('process', 'main'),
  };
}

function pair(handlers: Partial<ProcessHandlers> = {}) {
  const ports = joined();
  const took = vi.fn();
  const context = vi.fn();
  const main = mainEnd(
    TEST_CHANNEL,
    ports.main,
    { lookup: ({ key }) => ({ summary: `Summary of ${key}` }) },
    { took },
  );
  const process = processEnd(
    TEST_CHANNEL,
    ports.process,
    {
      read: ({ query }) => [query],
      wait: () => new Promise(() => {}),
      ...handlers,
    },
    { context },
  );
  return { main, process, took, context, sent: ports.sent };
}

afterEach(() => vi.useRealTimers());

describe('a channel', () => {
  it('answers a request either way', async () => {
    const { main, process } = pair();
    await expect(main.request('read', { query: 'issues' })).resolves.toEqual([
      'issues',
    ]);
    await expect(process.request('lookup', { key: 'NW-1' })).resolves.toEqual({
      summary: 'Summary of NW-1',
    });
    expect(main.waiting()).toBe(0);
  });

  it('tells an event, with the ports moved along', () => {
    const { main, process, took, context } = pair();
    main.tell('context', { keepFor: 30 }, ['a port']);
    process.tell('took', { ms: 4 });
    expect(context).toHaveBeenCalledWith({ keepFor: 30 }, ['a port']);
    expect(took).toHaveBeenCalledWith({ ms: 4 }, []);
  });

  it('fails a request with the other side’s error, redacted, and its ref', async () => {
    const { main } = pair({
      read: () => {
        throw Object.assign(
          new Error('Jira said no: token=abc123def456ghi789jkl012'),
          { ref: 'site:jira' },
        );
      },
    });
    const failed = await main
      .request('read', { query: 'issues' })
      .catch((error: ChannelError) => error);
    expect(failed).toBeInstanceOf(ChannelError);
    expect(failed).toMatchObject({ ref: 'site:jira', timedOut: false });
    expect((failed as Error).message).toMatch(/^Jira said no/);
    expect((failed as Error).message).not.toContain('abc123def456ghi789jkl012');
  });

  it('fails a request nobody answers by that name', async () => {
    const { process } = pair();
    await expect(
      (process.request as (name: string, input: unknown) => Promise<unknown>)(
        'unknown',
        null,
      ),
    ).rejects.toThrow('Unknown request: unknown');
  });

  it('gives up after its timeout, and tells the other side to stop', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const { main, sent } = pair({
      wait: (_input, asked) => {
        signal = asked.signal;
        return new Promise(() => {});
      },
    });
    const waited = main.request('wait', null, { timeoutMs: 2000 });
    const failed = expect(waited).rejects.toMatchObject({
      message: 'wait took longer than 2s',
      timedOut: true,
    });
    await vi.advanceTimersByTimeAsync(2000);
    await failed;
    expect(signal?.aborted).toBe(true);
    expect(sent.at(-1)).toMatchObject({ kind: 'cancel' });
    expect(main.waiting()).toBe(0);
  });

  it('cancels when its signal aborts', async () => {
    let signal: AbortSignal | undefined;
    const { main } = pair({
      wait: (_input, asked) => {
        signal = asked.signal;
        return new Promise(() => {});
      },
    });
    const stop = new AbortController();
    const waited = main.request('wait', null, { signal: stop.signal });
    stop.abort();
    await expect(waited).rejects.toThrow('wait was cancelled');
    expect(signal?.aborted).toBe(true);
  });

  it('closed, fails what waits and what comes after, and hears nothing more', async () => {
    const { main, process, took } = pair();
    const waited = main.request('wait', null);
    main.close('read worker stopped (exit 1)');
    await expect(waited).rejects.toThrow('read worker stopped (exit 1)');
    await expect(main.request('read', { query: 'x' })).rejects.toThrow(
      'read worker stopped (exit 1)',
    );
    process.tell('took', { ms: 1 });
    expect(took).not.toHaveBeenCalled();
  });

  it('closed, aborts what it was answering and sends no answer', async () => {
    let signal: AbortSignal | undefined;
    const { main, process, sent } = pair({
      wait: (_input, asked) => {
        signal = asked.signal;
        return new Promise(() => {});
      },
    });
    void main.request('wait', null).catch(() => {});
    const before = sent.length;
    process.close('stopping');
    expect(signal?.aborted).toBe(true);
    expect(sent).toHaveLength(before);
  });

  it('hears only its own messages', async () => {
    const ports = joined();
    const took = vi.fn();
    mainEnd(
      TEST_CHANNEL,
      ports.main,
      { lookup: () => ({ summary: '' }) },
      { took },
    );
    ports.process.send({
      channel: 'other',
      kind: 'event',
      name: 'took',
      payload: { ms: 1 },
    });
    ports.process.send('not a message' as never);
    expect(took).not.toHaveBeenCalled();
  });
});
