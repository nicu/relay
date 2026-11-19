// What the service worker and the offscreen page say about a video
// (extension/src/video.ts, offscreen.ts).

/** What the service worker asks the offscreen page. */
export type OffscreenRequest =
  | { kind: 'start'; id: string; fps: number; bitrate: number }
  | { kind: 'frame'; id: string; data: string }
  | { kind: 'stop'; id: string }
  | { kind: 'chunk'; id: string; index: number; size: number }
  | { kind: 'drop'; id: string };

/** As sent: marked for the offscreen page, which other pages ignore. */
export type ToOffscreen = { target: 'offscreen' } & OffscreenRequest;

/** A video made, or why not. */
export type VideoMade =
  | { ok: true; type: string; size: number; width: number; height: number }
  | { ok: false; error: string };
