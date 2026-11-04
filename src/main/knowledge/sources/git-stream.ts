// Git for outputs too large to hold: the whole history, every file at a
// revision, blobs. The same hardened settings as the Assistant's runner
// (`assistant/tools/run.ts`: a repository's config never runs a program),
// but streamed, with no size cap or timeout, and stopped by a signal.
//
// - `gitRecords(repo, args, separator, onRecord, options)`: git's output
//   as text, one record per separator, as it arrives.
// - `gitLines(repo, args, options)`: the non-empty lines (or NUL-separated
//   records), collected.
// - `readBlobs(repo, blobs, signal)`: blobs' bytes, by `git cat-file --batch`.

import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { SAFE_CONFIG, SAFE_ENV, stopSignal } from '../../assistant/tools/run';

export interface StreamOptions {
  signal?: AbortSignal;
  /** Text for git's stdin (revisions for `--stdin`, blob ids). */
  input?: string;
}

/** Runs git, handing each chunk of stdout to `onChunk`; rejects with git's own words. */
function gitStream(
  repo: string,
  args: string[],
  onChunk: (chunk: Buffer) => void,
  { signal, input }: StreamOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', [...SAFE_CONFIG, ...args], {
      cwd: repo,
      env: { ...process.env, ...SAFE_ENV },
      signal: signal ? AbortSignal.any([signal, stopSignal]) : stopSignal,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stderr = '';
    let failed: Error | null = null;
    child.stdout.on('data', (chunk: Buffer) => {
      if (failed) return;
      try {
        onChunk(chunk);
      } catch (error) {
        failed = error as Error;
        child.kill();
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 8192) stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      failed ??= error;
    });
    child.on('close', (code) => {
      if (signal?.aborted) reject(signal.reason ?? failed);
      else if (failed) reject(failed);
      else if (code !== 0)
        reject(new Error(stderr.trim() || `git ${args[0]} failed (${code})`));
      else resolve();
    });
    // A child that exits before reading all of it is not an error here.
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

/** Git's output as UTF-8 text, split on `separator`, each record as it completes. */
export async function gitRecords(
  repo: string,
  args: string[],
  separator: string,
  onRecord: (record: string) => void,
  options?: StreamOptions,
): Promise<void> {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  const take = (text: string) => {
    pending += text;
    let at = pending.indexOf(separator);
    let from = 0;
    while (at >= 0) {
      onRecord(pending.slice(from, at));
      from = at + separator.length;
      at = pending.indexOf(separator, from);
    }
    pending = pending.slice(from);
  };
  await gitStream(repo, args, (chunk) => take(decoder.write(chunk)), options);
  take(decoder.end());
  if (pending) onRecord(pending);
}

/** The non-empty records of git's output: lines, or NUL-separated with `-z`. */
export async function gitLines(
  repo: string,
  args: string[],
  { separator = '\n', ...options }: StreamOptions & { separator?: string } = {},
): Promise<string[]> {
  const lines: string[] = [];
  await gitRecords(
    repo,
    args,
    separator,
    (line) => {
      if (line) lines.push(line);
    },
    options,
  );
  return lines;
}

/**
 * The bytes of each blob, by id; a blob git lacks is left out. Callers keep
 * a batch's total size bounded: all of it is held at once.
 */
export async function readBlobs(
  repo: string,
  blobs: readonly string[],
  signal?: AbortSignal,
): Promise<Map<string, Buffer>> {
  const chunks: Buffer[] = [];
  await gitStream(
    repo,
    ['cat-file', '--batch'],
    (chunk) => chunks.push(chunk),
    {
      signal,
      input: blobs.map((blob) => `${blob}\n`).join(''),
    },
  );
  const out = Buffer.concat(chunks);
  const found = new Map<string, Buffer>();
  let at = 0;
  while (at < out.length) {
    const eol = out.indexOf(0x0a, at);
    if (eol < 0) break;
    // `<id> <type> <size>`, or `<name> missing`.
    const [id, type, size] = out.toString('utf8', at, eol).split(' ');
    at = eol + 1;
    if (type === 'missing' || size === undefined) continue;
    const length = Number(size);
    if (type === 'blob') found.set(id, out.subarray(at, at + length));
    at += length + 1;
  }
  return found;
}
