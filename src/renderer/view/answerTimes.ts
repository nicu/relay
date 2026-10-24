// Settings › Model's answer times: the stored timings of the model in use
// as a histogram's bins, its percentiles and figures.

import type { TurnTiming } from '../../shared/assistant';
import { seconds } from './assistantShape';

const BINS = 24;
/** Fewer answers than this make no spread worth drawing. */
export const MIN_ANSWERS = 3;

/** The value at `p` (0–1) of sorted values. */
function percentile(sorted: number[], p: number) {
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}

/** A round end for the axis at or past `ms`: 5, 10, 15, 20, 30, 45, 60 s… */
function axisEnd(ms: number) {
  const steps = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600];
  const s = ms / 1000;
  return (steps.find((step) => step >= s) ?? Math.ceil(s / 60) * 60) * 1000;
}

/**
 * The model's answers (newest first, as stored) as the presenter draws
 * them: whole turns binned up to a little past p95 (slower ones in the last
 * bin), p50 and p95 marked, the latest dotted; null under `MIN_ANSWERS`.
 */
export function answerTimesView(timings: readonly TurnTiming[], model: string) {
  const mine = timings.filter((timing) => timing.model === model);
  if (mine.length < MIN_ANSWERS) return null;
  const sorted = mine.map((timing) => timing.ms).sort((a, b) => a - b);
  const p50 = percentile(sorted, 0.5);
  const p95 = percentile(sorted, 0.95);
  const end = axisEnd(p95 * 1.2);
  const bin = (ms: number) => Math.min(BINS - 1, Math.floor((ms / end) * BINS));
  const bins = Array.from({ length: BINS }, () => 0);
  for (const ms of sorted) bins[bin(ms)] += 1;
  const firsts = mine
    .flatMap((timing) => (timing.firstMs === undefined ? [] : [timing.firstMs]))
    .sort((a, b) => a - b);
  const at = (ms: number) => Math.min(1, ms / end);
  const latest = mine[0];
  return {
    figure: seconds(p50),
    note: `median answer · ${mine.length} answers`,
    bins,
    markers: [
      { key: 'p50', x: at(p50), label: 'p50' },
      { key: 'p95', x: at(p95), label: 'p95' },
    ],
    marked: bin(latest.ms),
    axis: [
      '0s',
      seconds(end / 2),
      `${seconds(end)}${sorted[sorted.length - 1] > end ? '+' : ''}`,
    ] as [string, string, string],
    rows: [
      { label: 'p50', value: seconds(p50) },
      { label: 'p95', value: seconds(p95) },
      ...(firsts.length > 0
        ? [
            {
              label: 'First words, median',
              value: seconds(percentile(firsts, 0.5)),
            },
          ]
        : []),
      { label: 'Latest (dotted)', value: seconds(latest.ms) },
    ],
    label: `Answer times for ${model}: median ${seconds(p50)}, p95 ${seconds(p95)}`,
  };
}
