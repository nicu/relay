// The Captures page's rows, filter and panel facts (docs/plans/
// browser-bridge.md › Captures): what each kind of capture looks like.

import { recordingLine, videoLine, type Capture } from '../../shared/captures';
import {
  formatAge,
  formatDayClock,
  type TimeFormat,
} from '../../shared/format';
import type { IconName, SegmentedOption } from '../primitives';

export type CapturesFilter = 'all' | Capture['kind'];

export const CAPTURE_FILTERS: readonly SegmentedOption<CapturesFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'screenshot', label: 'Screenshots' },
  { value: 'video', label: 'Videos' },
  { value: 'recording', label: 'Network' },
];

export const CAPTURE_KINDS: Record<Capture['kind'], string> = {
  screenshot: 'Screenshot',
  video: 'Video',
  recording: 'Network log',
};

const ICONS: Record<Capture['kind'], IconName> = {
  screenshot: 'image',
  video: 'video',
  recording: 'lucide:network',
};

const AREAS = {
  viewport: 'What showed',
  page: 'Full page',
  element: 'One element',
} as const;

/** A capture's own details in a line: its size, length, or what went wrong. */
export function captureDetail(capture: Capture) {
  switch (capture.kind) {
    case 'screenshot':
      return capture.target
        ? `${AREAS[capture.area]} · ${capture.target}`
        : AREAS[capture.area];
    case 'video':
      return videoLine(capture);
    case 'recording':
      return recordingLine(capture);
  }
}

/** What a capture was of: its page's title, else its host, else its URL. */
export function captureSubject(capture: Capture) {
  if (capture.title) return capture.title;
  try {
    return new URL(capture.url).host || capture.url;
  } catch {
    return capture.url || 'A browser tab';
  }
}

/** One row: the kind's icon, what it was of, its details, who took it, when. */
export function captureRowView(
  capture: Capture,
  now: number,
  timeFormat: TimeFormat,
) {
  return {
    id: capture.id,
    kind: capture.kind,
    icon: ICONS[capture.kind],
    title: `${CAPTURE_KINDS[capture.kind]} · ${captureSubject(capture)}`,
    detail: captureDetail(capture),
    by: capture.by ?? '',
    age: formatAge(capture.at, now),
    when: formatDayClock(capture.at, timeFormat),
  };
}

/** The panel's facts, the first one when it was taken. */
export function captureFacts(capture: Capture, timeFormat: TimeFormat) {
  return [
    {
      label: 'When',
      value: formatDayClock(capture.at, timeFormat),
    },
    { label: 'Page', value: capture.url },
    ...(capture.by ? [{ label: 'Taken by', value: capture.by }] : []),
    { label: 'Details', value: captureDetail(capture) },
    ...(capture.kind === 'video' && capture.ended
      ? [{ label: 'Stopped', value: capture.ended }]
      : []),
    ...(capture.kind === 'recording' && capture.unredacted
      ? [{ label: 'Secrets', value: 'Kept as they were (not redacted)' }]
      : []),
  ];
}

/** A recording's sections for the panel: failures, slow requests, errors, left out. */
export function recordingSections(capture: Capture) {
  if (capture.kind !== 'recording' || !capture.summary) return [];
  const { failed, slowest, firstErrors, dropped } = capture.summary;
  const left = Object.entries(dropped)
    .filter(([, count]) => count > 0)
    .map(([why, count]) => `${count} ${why}`);
  return [
    { title: 'Failed requests', lines: failed, tone: 'bad' as const },
    { title: 'Console errors', lines: firstErrors, tone: 'bad' as const },
    { title: 'Slowest', lines: slowest, tone: 'plain' as const },
    ...(left.length
      ? [
          {
            title: 'Left out',
            lines: [left.join(', ')],
            tone: 'plain' as const,
          },
        ]
      : []),
  ].filter((section) => section.lines.length > 0);
}

export const capturesOfKind = (
  captures: readonly Capture[],
  filter: CapturesFilter,
) => (filter === 'all' ? captures : captures.filter((c) => c.kind === filter));
