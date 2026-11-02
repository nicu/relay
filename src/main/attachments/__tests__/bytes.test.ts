// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  filesToKeep,
  imageHeaders,
  judgeRangeAnswer,
  parseContentRange,
  parseRange,
  sniff,
  sniffVideo,
  typeOfLabel,
  videoHeaders,
  videoRangeHeaders,
} from '../bytes';

vi.mock('electron', () => {
  throw new Error('Byte decisions must not import electron.');
});

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe('sniff', () => {
  it('names the image the bytes are', () => {
    expect(sniff(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe(
      'image/png',
    );
    expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniff(text('GIF89a'))).toBe('image/gif');
    expect(sniff(text('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
  });

  it('refuses everything else, whatever the file calls itself', () => {
    expect(sniff(text('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniff(text('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniff(text('RIFF\0\0\0\0WAVEfmt '))).toBeNull();
    expect(sniff(bytes())).toBeNull();
  });
});

describe('sniffVideo', () => {
  it('reads MP4 and QuickTime as MP4, and EBML as WebM', () => {
    for (const box of ['ftyp', 'moov', 'mdat', 'wide', 'free']) {
      expect(sniffVideo(text(`\0\0\0\x20${box}isom`))).toBe('video/mp4');
    }
    expect(sniffVideo(bytes(0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0))).toBe(
      'video/webm',
    );
  });

  it('refuses everything else', () => {
    expect(sniffVideo(text('\0\0\0\x20boxx'))).toBeNull();
    expect(sniffVideo(text('<html>'))).toBeNull();
    expect(sniffVideo(bytes())).toBeNull();
  });
});

describe('parseRange', () => {
  it('reads each form of one range', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange(' bytes=1-2 ', 1000)).toEqual({ start: 1, end: 2 });
  });

  it('stops a range at the file’s end', () => {
    expect(parseRange('bytes=900-5000', 1000)).toEqual({
      start: 900,
      end: 999,
    });
    expect(parseRange('bytes=-5000', 1000)).toEqual({ start: 0, end: 999 });
  });

  it('means the whole file with no header', () => {
    expect(parseRange(null, 1000)).toBeNull();
  });

  it('refuses what it can’t serve', () => {
    for (const header of [
      'bytes=',
      'bytes=-',
      'bytes=-0',
      'bytes=5-1',
      'bytes=1000-',
      'bytes=1000-2000',
      'bytes=0-1,5-6',
      'items=0-1',
      'bytes=a-b',
      'bytes=-1-2',
      '',
    ]) {
      expect(parseRange(header, 1000)).toBe('invalid');
    }
  });

  it('refuses any range on an empty file', () => {
    expect(parseRange('bytes=0-', 0)).toBe('invalid');
  });
});

describe('parseContentRange', () => {
  it('reads an answer', () => {
    expect(parseContentRange('bytes 0-9/100')).toEqual({
      start: 0,
      end: 9,
      size: 100,
    });
  });

  it('refuses a malformed or impossible one', () => {
    for (const header of [
      null,
      '',
      'bytes */100',
      'bytes 0-9/*',
      'bytes 9-0/100',
      'bytes 0-100/100',
      'items 0-9/100',
    ]) {
      expect(parseContentRange(header)).toBeNull();
    }
  });
});

describe('judgeRangeAnswer', () => {
  const asked = { start: 10, end: 19, size: 100 };
  const answer = (
    status: number,
    contentRange: string | null = null,
    contentLength: string | null = null,
  ) => ({ status, contentRange, contentLength });

  it('takes a 206 of the bytes asked for', () => {
    expect(judgeRangeAnswer(answer(206, 'bytes 10-19/100', '10'), asked)).toBe(
      'fits',
    );
    expect(judgeRangeAnswer(answer(206, 'bytes 10-19/100'), asked)).toBe(
      'fits',
    );
  });

  it('takes a 200 only for the whole file', () => {
    const whole = { start: 0, end: 99, size: 100 };
    expect(judgeRangeAnswer(answer(200), whole)).toBe('fits');
    expect(judgeRangeAnswer(answer(200, null, '100'), whole)).toBe('fits');
    expect(judgeRangeAnswer(answer(200, null, '99'), whole)).toBe('refused');
  });

  it('notes a 200 to a partial range: Jira ignores ranges', () => {
    expect(judgeRangeAnswer(answer(200, null, '100'), asked)).toBe('ignored');
  });

  it('refuses other bytes, another file size or a wrong length', () => {
    for (const contentRange of [
      'bytes 11-19/100',
      'bytes 10-20/100',
      'bytes 10-19/101',
      'nonsense',
      null,
    ]) {
      expect(judgeRangeAnswer(answer(206, contentRange), asked)).toBe(
        'refused',
      );
    }
    expect(judgeRangeAnswer(answer(206, 'bytes 10-19/100', '11'), asked)).toBe(
      'refused',
    );
  });

  it('refuses any other status', () => {
    expect(judgeRangeAnswer(answer(416), asked)).toBe('refused');
    expect(judgeRangeAnswer(answer(302), asked)).toBe('refused');
  });
});

describe('headers', () => {
  it('never lets Chromium sniff or keep what’s served', () => {
    for (const headers of [
      videoHeaders('video/mp4'),
      imageHeaders('image/png'),
    ]) {
      expect(headers['X-Content-Type-Options']).toBe('nosniff');
      expect(headers['Cache-Control']).toBe('no-store');
    }
  });

  it('says a range only for a range', () => {
    const range = { start: 5, end: 9, size: 100 };
    expect(videoRangeHeaders('video/webm', range, true)).toMatchObject({
      'Content-Length': '5',
      'Content-Range': 'bytes 5-9/100',
      'Accept-Ranges': 'bytes',
    });
    expect(videoRangeHeaders('video/webm', range, false)).not.toHaveProperty(
      'Content-Range',
    );
  });

  it('serves QuickTime as MP4 before its bytes are seen', () => {
    expect(typeOfLabel({ mimeType: 'video/quicktime' })).toBe('video/mp4');
    expect(typeOfLabel({ mimeType: 'VIDEO/WEBM' })).toBe('video/webm');
  });
});

describe('filesToKeep', () => {
  const file = (size: number, viewedAt: number) => ({ size, viewedAt });

  it('keeps the newest views that fit', () => {
    const [a, b, c] = [file(40, 30), file(40, 20), file(40, 10)];
    expect(filesToKeep([a, b, c], 0, 100)).toEqual(new Set([a, b]));
  });

  it('counts nothing past the keep window', () => {
    const [a, old] = [file(40, 30), file(1000, 5)];
    expect(filesToKeep([a, old], 10, 100)).toEqual(new Set([a]));
  });

  it('lets nothing in once the limit is passed, however small', () => {
    const [big, small] = [file(150, 30), file(1, 20)];
    expect(filesToKeep([big, small], 0, 100)).toEqual(new Set());
  });
});
