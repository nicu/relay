import { describe, expect, it } from 'vitest';
import type { Capture } from '../../../shared/captures';
import {
  captureFacts,
  captureRowView,
  capturesOfKind,
  recordingSections,
} from '../capturesPage';

const base = {
  id: 'id-1',
  url: 'http://localhost:3000/book',
  at: Date.UTC(2026, 10, 19, 14, 0),
};

const shot: Capture = {
  ...base,
  kind: 'screenshot',
  format: 'png',
  area: 'element',
  target: '#total',
  title: 'Book',
  by: 'Claude Code',
};
const video: Capture = {
  ...base,
  id: 'id-2',
  kind: 'video',
  format: 'mp4',
  seconds: 42,
  width: 1280,
  height: 720,
  size: 3.1 * 1024 * 1024,
};
const recording: Capture = {
  ...base,
  id: 'id-3',
  kind: 'recording',
  seconds: 12,
  requests: 34,
  failed: 2,
  errors: 1,
  warnings: 0,
  summary: {
    failed: ['POST /api/book → 500 (812ms)'],
    slowest: [],
    firstErrors: ['TypeError: x is undefined'],
    dropped: { images: 41, analytics: 0 },
  },
};

describe('the Captures page', () => {
  it('draws each kind as a row: what, of what, its details, who', () => {
    const now = base.at + 5 * 60_000;
    expect(captureRowView(shot, now, '24h')).toMatchObject({
      title: 'Screenshot · Book',
      detail: 'One element · #total',
      by: 'Claude Code',
      age: '5m',
    });
    // No title: the page's host.
    expect(captureRowView(video, now, '24h')).toMatchObject({
      title: 'Video · localhost:3000',
      detail: '0:42 · 1280×720 · 3.1 MB',
    });
    expect(captureRowView(recording, now, '24h').detail).toBe(
      '34 requests · 2 failed · 1 error',
    );
  });

  it('filters by kind', () => {
    const all = [shot, video, recording];
    expect(capturesOfKind(all, 'all')).toHaveLength(3);
    expect(capturesOfKind(all, 'video').map((c) => c.id)).toEqual(['id-2']);
  });

  it('shows a recording’s findings, empty ones left out', () => {
    expect(recordingSections(recording)).toEqual([
      {
        title: 'Failed requests',
        lines: ['POST /api/book → 500 (812ms)'],
        tone: 'bad',
      },
      {
        title: 'Console errors',
        lines: ['TypeError: x is undefined'],
        tone: 'bad',
      },
      { title: 'Left out', lines: ['41 images'], tone: 'plain' },
    ]);
    expect(recordingSections(shot)).toEqual([]);
  });

  it('says who took it, when one is known', () => {
    expect(captureFacts(shot, '24h').map((f) => f.label)).toEqual([
      'When',
      'Page',
      'Taken by',
      'Details',
    ]);
    expect(captureFacts(video, '24h').map((f) => f.label)).not.toContain(
      'Taken by',
    );
  });
});
