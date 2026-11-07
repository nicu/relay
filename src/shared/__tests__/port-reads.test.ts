import { describe, expect, it, vi } from 'vitest';
import { createPortReads, type ReadPort } from '../data/port-reads';
import type { PortRead } from '../data/read-worker';

function setup() {
  let givePort: (port: ReadPort | undefined) => void = () => undefined;
  let lose: () => void = () => undefined;
  const viaMain = vi.fn(async (query: string) => `main:${query}`);
  const read = createPortReads({
    viaMain,
    onPort: (listener) => (givePort = listener),
    onLost: (listener) => (lose = listener),
  });
  const port = () => {
    const sent: PortRead[] = [];
    const given: ReadPort & {
      sent: PortRead[];
      answer: (id: number, value: unknown) => void;
    } = {
      sent,
      postMessage: (message) => sent.push(message),
      onmessage: null,
      start: vi.fn(),
      close: vi.fn(),
      answer: (id, value) =>
        given.onmessage?.({ data: { id, ok: true, value } }),
    };
    return given;
  };
  return {
    read,
    viaMain,
    givePort: (p: ReadPort) => givePort(p),
    lose: () => lose(),
    port,
  };
}

describe('a window’s reads', () => {
  it('go to main until a port comes, then the worker’s queries go on it', async () => {
    const { read, viaMain, givePort, port } = setup();
    await expect(read('people', {}, undefined)).resolves.toBe('main:people');
    const given = port();
    givePort(given);
    expect(given.start).toHaveBeenCalled();
    const answered = read('people', {}, undefined);
    expect(given.sent).toEqual([
      { id: 1, query: 'people', params: {}, options: undefined },
    ]);
    given.answer(1, 'worker:people');
    await expect(answered).resolves.toBe('worker:people');
    // Not the worker's: main, as before.
    await expect(read('inbox', {}, undefined)).resolves.toBe('main:inbox');
    expect(viaMain).toHaveBeenCalledTimes(2);
  });

  it('turn a refusal into an error', async () => {
    const { read, givePort, port } = setup();
    const given = port();
    givePort(given);
    const answered = read('people', 'x', undefined);
    given.onmessage?.({
      data: { id: 1, ok: false, message: 'people: params must be an object.' },
    });
    await expect(answered).rejects.toThrow('params must be an object');
  });

  it('ask main for what was waiting when the process stops, and after', async () => {
    const { read, viaMain, givePort, lose, port } = setup();
    const given = port();
    givePort(given);
    const waiting = read('issueList', { view: 'assigned' }, undefined);
    lose();
    expect(given.close).toHaveBeenCalled();
    await expect(waiting).resolves.toBe('main:issueList');
    await expect(read('people', {}, undefined)).resolves.toBe('main:people');
    expect(viaMain).toHaveBeenCalledTimes(2);
  });

  it('move to a new port, asking main for what the old one held', async () => {
    const { read, givePort, port } = setup();
    const first = port();
    givePort(first);
    const waiting = read('people', {}, undefined);
    const second = port();
    givePort(second);
    await expect(waiting).resolves.toBe('main:people');
    void read('people', {}, undefined);
    expect(second.sent).toHaveLength(1);
  });
});
