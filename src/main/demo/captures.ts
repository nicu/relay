// The demo's captures (docs/plans/browser-bridge.md › Captures): one of each
// kind of a booking page Claude Code tested, so the Captures page has
// something to show and its flows something to act on; and the tester's own
// recording of Northwind's order page, where NW-212's warehouse status fails
// (the testing tutorial). Written into the demo's own folder, never the
// user's.

import type { CaptureHub } from '../browser/capture-hub';

/** A 1×1 PNG. */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** An MP4's header alone: kept and listed as one, though it won't play. */
const MP4_HEADER = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from('ftypisom', 'ascii'),
  Buffer.alloc(12),
]);

export function seedCaptures({ store, changed }: CaptureHub) {
  if (store.list().length > 0) return;
  const page = { url: 'http://localhost:3000/book', title: 'Harbor Hotel' };
  store.saveScreenshot(PIXEL, {
    ...page,
    area: 'element',
    target: 'Booking summary',
    by: 'Claude Code',
  });
  store.saveRecording(
    { har: { log: { version: '1.2', entries: [] } }, console: [] },
    {
      ...page,
      by: 'Claude Code',
      seconds: 12,
      requests: 34,
      failed: 1,
      errors: 1,
      warnings: 0,
      summary: {
        failed: ['POST http://localhost:3000/api/book → 500 (812ms)'],
        slowest: ['GET http://localhost:3000/api/rooms → 200 (640ms)'],
        firstErrors: ['TypeError: booking.total is undefined'],
        dropped: { images: 41, analytics: 12 },
      },
    },
  );
  store.saveVideo(MP4_HEADER, {
    ...page,
    by: 'You, in the extension',
    seconds: 42,
    width: 1280,
    height: 720,
  });
  // Recorded from the extension's menu while testing NW-212.
  store.saveRecording(
    { har: { log: { version: '1.2', entries: [] } }, console: [] },
    {
      url: 'http://localhost:3000/orders/1042',
      title: 'Northwind order 1042',
      by: 'You, in the extension',
      seconds: 18,
      requests: 27,
      failed: 1,
      errors: 1,
      warnings: 0,
      summary: {
        failed: [
          'GET http://localhost:3000/api/orders/1042/warehouse-status → 500 (233ms)',
        ],
        slowest: ['GET http://localhost:3000/api/orders/1042 → 200 (410ms)'],
        firstErrors: ['TypeError: shipments[1].warehouse is undefined'],
        dropped: { images: 18, analytics: 9 },
      },
    },
  );
  changed();
}
