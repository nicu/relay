// How long the model in use has taken to answer lately: its stored turn
// timings as percentiles. Settings › Model draws them; anything else (MCP, a
// plugin) can report the same figures.

import type { TurnTiming } from './assistant';

/** Fewer answers than this make no spread worth drawing. */
export const MIN_ANSWERS = 3;

/** The value at `p` (0–1) of sorted values. */
export function percentile(sorted: readonly number[], p: number) {
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}

export interface TurnTimingStats {
  /** The model's answers, newest first (as stored). */
  answers: TurnTiming[];
  /** Their whole turns in ms, fastest first. */
  sorted: number[];
  p50: number;
  p95: number;
  /** The median to first words, when some answer recorded it. */
  firstP50?: number;
  /** The newest answer. */
  latest: TurnTiming;
}

/** One model's answers among the timings, and their spread; null under `MIN_ANSWERS`. */
export function turnTimingStats(
  timings: readonly TurnTiming[],
  model: string,
): TurnTimingStats | null {
  const answers = timings.filter((timing) => timing.model === model);
  if (answers.length < MIN_ANSWERS) return null;
  const sorted = answers.map((timing) => timing.ms).sort((a, b) => a - b);
  const firsts = answers
    .flatMap((timing) => (timing.firstMs === undefined ? [] : [timing.firstMs]))
    .sort((a, b) => a - b);
  return {
    answers,
    sorted,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    firstP50: firsts.length > 0 ? percentile(firsts, 0.5) : undefined,
    latest: answers[0],
  };
}
