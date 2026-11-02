import type { ImageType, VideoType } from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';

/** Enough of a file to tell PNG, JPEG, GIF, WebP, MP4 and WebM apart. */
export const SNIFF_BYTES = 12;

const matches = (bytes: Uint8Array, offset: number, ...expected: number[]) =>
  expected.every((byte, i) => bytes[offset + i] === byte);

/** The image type the bytes really are, whatever Jira says; null if none we draw. */
export function sniff(bytes: Uint8Array): ImageType | null {
  const at = (offset: number, ...expected: number[]) =>
    matches(bytes, offset, ...expected);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50))
    return 'image/webp';
  return null;
}

/** ISO BMFF (MP4) and QuickTime files open with one of these boxes. */
const MP4_BOXES = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free']);

/**
 * The video type the bytes really are: MP4 for MP4 and QuickTime (served as
 * MP4, which Chromium's demuxer reads either way), WebM for WebM and
 * Matroska (EBML); null for anything else.
 */
export function sniffVideo(bytes: Uint8Array): VideoType | null {
  if (MP4_BOXES.has(String.fromCharCode(...bytes.subarray(4, 8)))) {
    return 'video/mp4';
  }
  if (matches(bytes, 0, 0x1a, 0x45, 0xdf, 0xa3)) return 'video/webm';
  return null;
}

/**
 * The part of a file of `size` bytes a `Range` header asks for: one range,
 * `bytes=a-b`, `bytes=a-` or `bytes=-n`. Null without a header (the whole
 * file); 'invalid' for anything else or a range past the end.
 */
export function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | null | 'invalid' {
  if (header === null) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return 'invalid';
  const [, from, to] = match;
  let start: number;
  let end = size - 1;
  if (!from) {
    // The last n bytes.
    const last = Number(to);
    if (last === 0) return 'invalid';
    start = Math.max(0, size - last);
  } else {
    start = Number(from);
    if (to) {
      if (Number(to) < start) return 'invalid';
      end = Math.min(Number(to), end);
    }
  }
  return start < size ? { start, end } : 'invalid';
}

/** A `Content-Range: bytes a-b/size` answer; null for anything else. */
export function parseContentRange(
  header: string | null,
): { start: number; end: number; size: number } | null {
  const match = header && /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header.trim());
  if (!match) return null;
  const [start, end, size] = match.slice(1).map(Number);
  return start <= end && end < size ? { start, end, size } : null;
}

/**
 * What Jira's answer to a range is: `fits`, the bytes asked for of a file the
 * size Jira listed (206 with a matching Content-Range, or 200 when the whole
 * file was asked for); `ignored`, a 200 to a partial range, so Jira ignores
 * `Range`; else `refused`.
 */
export function judgeRangeAnswer(
  answer: {
    status: number;
    contentRange: string | null;
    contentLength: string | null;
  },
  asked: { start: number; end: number; size: number },
): 'fits' | 'ignored' | 'refused' {
  const { start, end, size } = asked;
  const whole = start === 0 && end === size - 1;
  if (answer.status === 200 && !whole) return 'ignored';
  const got =
    answer.status === 206
      ? parseContentRange(answer.contentRange)
      : answer.status === 200
        ? asked
        : null;
  const fits =
    got !== null &&
    got.start === start &&
    got.end === end &&
    got.size === size &&
    (answer.contentLength === null ||
      Number(answer.contentLength) === end - start + 1);
  return fits ? 'fits' : 'refused';
}

/** What a video is served as before its bytes are seen: QuickTime as MP4. */
export const typeOfLabel = (attachment: Pick<Attachment, 'mimeType'>) =>
  (attachment.mimeType.toLowerCase() === 'video/webm'
    ? 'video/webm'
    : 'video/mp4') satisfies VideoType;

/** Headers for every video answer. `no-store`: Chromium's HTTP cache keeps no copy. */
export const videoHeaders = (type: VideoType) => ({
  'Content-Type': type,
  'Accept-Ranges': 'bytes',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
});

/** Headers for a video answer of bytes `start`-`end`, a range or the whole file. */
export const videoRangeHeaders = (
  type: VideoType,
  range: { start: number; end: number; size: number },
  partial: boolean,
) => ({
  ...videoHeaders(type),
  'Content-Length': String(range.end - range.start + 1),
  ...(partial && {
    'Content-Range': `bytes ${range.start}-${range.end}/${range.size}`,
  }),
});

/** Headers for every image answer. `no-store`: as a video's. */
export const imageHeaders = (type: ImageType) => ({
  'Content-Type': type,
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
});

/**
 * Which cached files stay: newest views first, none unviewed since `oldest`,
 * and only while the running total fits `maxBytes`.
 */
export function filesToKeep<T extends { size: number; viewedAt: number }>(
  byNewestView: T[],
  oldest: number,
  maxBytes: number,
): Set<T> {
  let total = 0;
  const keep = new Set<T>();
  for (const entry of byNewestView) {
    if (entry.viewedAt < oldest) continue;
    total += entry.size;
    if (total <= maxBytes) keep.add(entry);
  }
  return keep;
}
