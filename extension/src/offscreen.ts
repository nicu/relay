// The extension's offscreen page (docs/plans/browser-bridge.md › Video): a
// tab's screencast frames drawn on a canvas as they come, and the canvas
// recorded by Chrome's own MediaRecorder, as MP4 (H.264) where Chrome can,
// WebM where it can't. Real time: a pause holds its frame for as long as it
// lasted. The service worker hands frames in and takes the file out in
// chunks; nothing leaves the extension otherwise.

import type { ToOffscreen, VideoMade } from './video-messages';

/** MP4 first (it plays in QuickTime and Jira), then WebM. */
const TYPES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm',
];

interface Recording {
  fps: number;
  bitrate: number;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D | null;
  recorder: MediaRecorder | null;
  type: string;
  chunks: Blob[];
  /** Frames are drawn in the order they came. */
  drawing: Promise<void>;
  file: Blob | null;
}

const recordings = new Map<string, Recording>();

const bitmapOf = async (base64: string) =>
  createImageBitmap(
    await (await fetch(`data:image/jpeg;base64,${base64}`)).blob(),
  );

/** The first frame sets the size (even, as H.264 wants) and starts recording. */
function begin(recording: Recording, frame: ImageBitmap) {
  const { canvas } = recording;
  canvas.width = Math.max(2, frame.width - (frame.width % 2));
  canvas.height = Math.max(2, frame.height - (frame.height % 2));
  recording.context = canvas.getContext('2d');
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('Chrome can’t record video here.');
  recording.type = type;
  const recorder = new MediaRecorder(canvas.captureStream(recording.fps), {
    mimeType: type,
    videoBitsPerSecond: recording.bitrate,
  });
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) recording.chunks.push(event.data);
  };
  recorder.start(1000);
  recording.recorder = recorder;
}

async function draw(recording: Recording, data: string) {
  const frame = await bitmapOf(data);
  if (!recording.recorder) begin(recording, frame);
  const { canvas, context } = recording;
  // A frame of another size (the window resized) is fitted to the video.
  context?.drawImage(frame, 0, 0, canvas.width, canvas.height);
  frame.close();
}

async function stop(id: string): Promise<VideoMade> {
  const recording = recordings.get(id);
  if (!recording) return { ok: false, error: 'No such video.' };
  await recording.drawing;
  const { recorder } = recording;
  if (!recorder) {
    recordings.delete(id);
    return { ok: false, error: 'The tab showed nothing to record.' };
  }
  await new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.stop();
  });
  for (const track of (recorder.stream as MediaStream).getTracks())
    track.stop();
  recording.file = new Blob(recording.chunks, { type: recording.type });
  recording.chunks = [];
  return {
    ok: true,
    type: recording.type,
    size: recording.file.size,
    width: recording.canvas.width,
    height: recording.canvas.height,
  };
}

async function chunk(id: string, index: number, size: number) {
  const file = recordings.get(id)?.file;
  if (!file) return { ok: false as const, error: 'No such video.' };
  const bytes = new Uint8Array(
    await file.slice(index * size, (index + 1) * size).arrayBuffer(),
  );
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { ok: true as const, data: btoa(text) };
}

chrome.runtime.onMessage.addListener((raw, _sender, respond) => {
  const message = raw as ToOffscreen;
  if (message.target !== 'offscreen') return;
  switch (message.kind) {
    case 'start':
      recordings.set(message.id, {
        fps: message.fps,
        bitrate: message.bitrate,
        canvas: document.createElement('canvas'),
        context: null,
        recorder: null,
        type: '',
        chunks: [],
        drawing: Promise.resolve(),
        file: null,
      });
      respond({ ok: true });
      return;
    case 'frame': {
      const recording = recordings.get(message.id);
      if (recording)
        recording.drawing = recording.drawing
          .then(() => draw(recording, message.data))
          .catch(() => undefined);
      return;
    }
    case 'stop':
      void stop(message.id).then(respond, (error: unknown) =>
        respond({ ok: false, error: String(error) }),
      );
      return true;
    case 'chunk':
      void chunk(message.id, message.index, message.size).then(respond);
      return true;
    case 'drop':
      recordings.delete(message.id);
      respond({ ok: true });
      return;
  }
});
