import { describe, expect, it } from 'vitest';
import { percentile, turnTimingStats } from '../turn-timings';

const timing = (ms: number, model = 'm', firstMs?: number) => ({
  at: 0,
  model,
  ms,
  firstMs,
});

describe('percentile', () => {
  it('takes the value at or past the share', () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2);
    expect(percentile([1, 2, 3, 4], 0.95)).toBe(4);
    expect(percentile([7], 0)).toBe(7);
  });
});

describe('turnTimingStats', () => {
  it('is nothing under the minimum of answers', () => {
    expect(turnTimingStats([timing(1), timing(2)], 'm')).toBeNull();
  });

  it('counts only the model’s answers, the newest as latest', () => {
    const stats = turnTimingStats(
      [
        timing(3000),
        timing(1000, 'other'),
        timing(1000),
        timing(2000, 'm', 400),
      ],
      'm',
    );
    expect(stats).toMatchObject({
      sorted: [1000, 2000, 3000],
      p50: 2000,
      p95: 3000,
      firstP50: 400,
      latest: { ms: 3000 },
    });
    expect(stats?.answers).toHaveLength(3);
  });

  it('leaves out first words when no answer recorded them', () => {
    const stats = turnTimingStats([timing(1), timing(2), timing(3)], 'm');
    expect(stats?.firstP50).toBeUndefined();
  });
});
