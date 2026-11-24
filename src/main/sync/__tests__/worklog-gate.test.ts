// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { gate } from '../topics/worklogs';

describe('gate', () => {
  it('runs at most `limit` at once, the rest in turn', async () => {
    const inTurn = gate(2);
    let running = 0;
    let most = 0;
    const done: number[] = [];
    const task = (n: number) => () =>
      new Promise<number>((resolve) => {
        running += 1;
        most = Math.max(most, running);
        setTimeout(() => {
          running -= 1;
          done.push(n);
          resolve(n);
        }, 5);
      });
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((n) => inTurn(task(n))),
    );
    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
    expect(done).toHaveLength(5);
  });

  it('lets the next run after one fails', async () => {
    const inTurn = gate(1);
    const failed = inTurn(() => Promise.reject(new Error('429')));
    await expect(failed).rejects.toThrow('429');
    await expect(inTurn(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});

describe('gate, a slot freed', () => {
  it('goes to the one waiting, not to a call arriving meanwhile', async () => {
    const inTurn = gate(1);
    let running = 0;
    let most = 0;
    const task = () =>
      new Promise<void>((resolve) => {
        running += 1;
        most = Math.max(most, running);
        setTimeout(() => {
          running -= 1;
          resolve();
        }, 5);
      });
    const first = inTurn(task);
    const waiting = inTurn(task);
    // Arrives right as the first finishes, before the waiting one starts.
    const late = first.then(() => inTurn(task));
    await Promise.all([first, waiting, late]);
    expect(most).toBe(1);
  });
});
