// Settings › Model's answer times: the model's timing stats
// (shared/turn-timings.ts) as a histogram's bins, its markers and figures.

import type { TurnTimingStats } from '../../shared/turn-timings';
import { formatSeconds as seconds } from '../../shared/format';

const BINS = 24;

/** A round end for the axis at or past `ms`: 5, 10, 15, 20, 30, 45, 60 s… */
function axisEnd(ms: number) {
  const steps = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600];
  const s = ms / 1000;
  return (steps.find((step) => step >= s) ?? Math.ceil(s / 60) * 60) * 1000;
}

/**
 * The model's answers as the presenter draws them: whole turns binned up to
 * a little past p95 (slower ones in the last bin), p50 and p95 marked, the
 * latest dotted.
 */
export function answerTimesView(
  { answers, sorted, p50, p95, firstP50, latest }: TurnTimingStats,
  model: string,
) {
  const end = axisEnd(p95 * 1.2);
  const bin = (ms: number) => Math.min(BINS - 1, Math.floor((ms / end) * BINS));
  const bins = Array.from({ length: BINS }, () => 0);
  for (const ms of sorted) bins[bin(ms)] += 1;
  const at = (ms: number) => Math.min(1, ms / end);
  return {
    figure: seconds(p50),
    note: `median answer · ${answers.length} answers`,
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
      ...(firstP50 === undefined
        ? []
        : [{ label: 'First words, median', value: seconds(firstP50) }]),
      { label: 'Latest (dotted)', value: seconds(latest.ms) },
    ],
    label: `Answer times for ${model}: median ${seconds(p50)}, p95 ${seconds(p95)}`,
  };
}
