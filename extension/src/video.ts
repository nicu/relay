// Videos of a tab (docs/plans/browser-bridge.md › Video): Chrome's screencast
// through the tab's debugger session (shared with a network recording and
// screenshots), each frame handed to the offscreen page, which records it as
// MP4. Started by Relay or the popup; stopped by Relay, the popup, the time
// limit or the tab closing. Relay takes the file in chunks.

import {
  MAX_VIDEO_SECONDS,
  type VideoOptions,
  type VideoStopped,
} from '../../src/shared/browser';
import { acquire, onDetached, release } from './debuggee';
import type { OffscreenRequest, VideoMade } from './video-messages';

/** The bitrate a video is encoded at: a minute is about 20 MB at most. */
const BITRATE = 2_500_000;
/** The part of a file Relay takes per call. */
export const CHUNK_BYTES = 4 * 1024 * 1024;

interface Video {
  id: string;
  tabId: number;
  url: string;
  title?: string;
  startedAt: number;
  limit: ReturnType<typeof setTimeout>;
  ended?: string;
}

const videos = new Map<number, Video>();
/** Told when a video starts or stops (the tabs Relay sees say so). */
const listeners: (() => void)[] = [];
/** Told when a video stopped on its own (time limit, tab closed). */
let stoppedItself: (tabId: number, video: VideoStopped) => void = () =>
  undefined;

const toOffscreen = <T>(message: OffscreenRequest) =>
  chrome.runtime.sendMessage<T>({ target: 'offscreen', ...message });

async function offscreenPage() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['BLOBS'],
      justification: 'Records a tab’s frames into a video file.',
    })
    // Made meanwhile by another start: it's there.
    .catch((error: unknown) => {
      if (!/single offscreen/i.test(String(error))) throw error;
    });
}

const changed = () => {
  for (const listener of listeners) listener();
};

/** Whether a video of the tab is being recorded, and since when. */
export const videoOf = (tabId: number) => {
  const video = videos.get(tabId);
  return video ? { startedAt: video.startedAt } : null;
};

export function onVideoChange(listener: () => void) {
  listeners.push(listener);
}

export function onVideoStoppedItself(
  listener: (tabId: number, video: VideoStopped) => void,
) {
  stoppedItself = listener;
}

export async function startVideo(
  tab: { id: number; url?: string; title?: string },
  options: VideoOptions,
) {
  if (videos.has(tab.id))
    throw new Error('A video of this tab is being recorded already.');
  await offscreenPage();
  const id = crypto.randomUUID();
  await toOffscreen({ kind: 'start', id, fps: options.fps, bitrate: BITRATE });
  await acquire(tab.id);
  const video: Video = {
    id,
    tabId: tab.id,
    url: tab.url ?? '',
    ...(tab.title ? { title: tab.title } : {}),
    startedAt: Date.now(),
    limit: setTimeout(
      () => void finishItself(tab.id, 'It reached the 10-minute limit.'),
      MAX_VIDEO_SECONDS * 1000,
    ),
  };
  videos.set(tab.id, video);
  try {
    await chrome.debugger.sendCommand({ tabId: tab.id }, 'Page.enable');
    await chrome.debugger.sendCommand(
      { tabId: tab.id },
      'Page.startScreencast',
      {
        format: 'jpeg',
        quality: 80,
        maxWidth: options.maxWidth,
        maxHeight: options.maxHeight,
      },
    );
  } catch (error) {
    clearTimeout(video.limit);
    videos.delete(tab.id);
    await release(tab.id);
    await toOffscreen({ kind: 'drop', id });
    throw error;
  }
  changed();
}

/** Stops the tab's video; the file stays in the offscreen page for Relay. */
export async function stopVideo(tabId: number): Promise<VideoStopped> {
  const video = videos.get(tabId);
  if (!video) throw new Error('No video of this tab is being recorded.');
  videos.delete(tabId);
  clearTimeout(video.limit);
  if (!video.ended) {
    await chrome.debugger
      .sendCommand({ tabId }, 'Page.stopScreencast')
      .catch(() => undefined);
    await release(tabId);
  }
  changed();
  const made = await toOffscreen<VideoMade>({ kind: 'stop', id: video.id });
  if (!made.ok) throw new Error(made.error);
  return {
    videoId: video.id,
    type: made.type,
    size: made.size,
    width: made.width,
    height: made.height,
    seconds: Math.round((Date.now() - video.startedAt) / 1000),
    chunks: Math.max(1, Math.ceil(made.size / CHUNK_BYTES)),
    url: video.url,
    ...(video.title ? { title: video.title } : {}),
    ...(video.ended ? { ended: video.ended } : {}),
  };
}

/** A part of a stopped video's file; the last one lets the file go. */
export async function videoChunk(
  videoId: string,
  index: number,
  last: boolean,
) {
  const part = await toOffscreen<
    { ok: true; data: string } | { ok: false; error: string }
  >({ kind: 'chunk', id: videoId, index, size: CHUNK_BYTES });
  if (!part.ok) throw new Error(part.error);
  if (last) await toOffscreen({ kind: 'drop', id: videoId });
  return { data: part.data };
}

/** Stopped by the browser (the popup, the limit, the tab closing): told to Relay. */
export async function finishItself(tabId: number, why?: string) {
  const video = videos.get(tabId);
  if (!video) return;
  if (why) video.ended = why;
  try {
    stoppedItself(tabId, await stopVideo(tabId));
  } catch {
    // Nothing recorded: nothing to hand over.
  }
}

onDetached((tabId, reason) => {
  const video = videos.get(tabId);
  if (!video) return;
  video.ended =
    reason === 'target_closed'
      ? 'The tab closed.'
      : 'Chrome’s debugging bar was canceled.';
  void finishItself(tabId);
});

chrome.debugger.onEvent.addListener((source, method, raw) => {
  if (method !== 'Page.screencastFrame' || source.tabId === undefined) return;
  const video = videos.get(source.tabId);
  if (!video) return;
  const { data, sessionId } = raw as { data: string; sessionId: number };
  // Chrome sends the next frame once this one is acknowledged.
  void chrome.debugger
    .sendCommand(source, 'Page.screencastFrameAck', { sessionId })
    .catch(() => undefined);
  void toOffscreen({ kind: 'frame', id: video.id, data }).catch(
    () => undefined,
  );
});
