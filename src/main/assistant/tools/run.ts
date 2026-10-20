// Runs git and ripgrep without a shell, and trims what they say to a size a
// small model can hold.

import { execFile } from 'node:child_process';

export interface RunResult {
  ok: boolean;
  /** Exit code; null when it timed out or could not start. */
  code: number | null;
  stdout: string;
  stderr: string;
}

const TIMEOUT_MS = 15_000;
const MAX_BUFFER = 32 * 1024 * 1024;

/**
 * Aborted when the worker is told to stop: every child still running gets
 * killed with it, so none outlives the run.
 */
const stopping = new AbortController();

/** Kills every git and ripgrep still running; later runs fail at once. */
export function stopAll() {
  stopping.abort();
}

/** The worker's stop signal, for anything else that should end with it. */
export const stopSignal = stopping.signal;

/** Runs `file args` in `cwd`; never throws. */
export function run(
  file: string,
  args: string[],
  cwd: string,
  signal?: AbortSignal,
): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      {
        cwd,
        timeout: TIMEOUT_MS,
        maxBuffer: MAX_BUFFER,
        signal: signal ? AbortSignal.any([signal, stopSignal]) : stopSignal,
        windowsHide: true,
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        // Over maxBuffer: what came before the cut is still worth showing.
        const overflow =
          (error as { code?: unknown } | null)?.code ===
          'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
        if (overflow) {
          resolve({
            ok: true,
            code: 0,
            stdout: `${String(stdout ?? '')}\n[output over ${MAX_BUFFER / 1024 / 1024} MB; cut short]`,
            stderr: String(stderr ?? ''),
          });
          return;
        }
        const code =
          error == null
            ? 0
            : typeof error.code === 'number'
              ? error.code
              : null;
        resolve({
          ok: error == null,
          code,
          stdout: String(stdout ?? ''),
          stderr:
            String(stderr ?? '') ||
            (error && code == null ? error.message : ''),
        });
      },
    );
  });
}

/**
 * Repo config that would run a program (external diff, fsmonitor), off: a
 * linked repository's config must not execute anything.
 */
const SAFE_CONFIG = [
  '-c',
  'core.quotepath=off',
  '-c',
  'diff.external=',
  '-c',
  'core.fsmonitor=false',
];

/** Flags for anything that prints a diff: no external diff or textconv drivers. */
export const NO_DRIVERS = ['--no-ext-diff', '--no-textconv'];

/** `git args` in the repository. */
export function git(repo: string, args: string[], signal?: AbortSignal) {
  return run('git', [...SAFE_CONFIG, ...args], repo, signal);
}

/** Cuts `text` to `max` characters on a line break, saying how much was left out. */
export function trim(text: string, max: number, hint = ''): string {
  if (text.length <= max) return text;
  const cut = text.lastIndexOf('\n', max);
  const kept = text.slice(0, cut > max / 2 ? cut : max);
  const kb = (n: number) => `${Math.round(n / 1024)} KB`;
  return `${kept}\n[cut at ${kb(kept.length)} of ${kb(text.length)}${hint ? `; ${hint}` : ''}]`;
}

/** The first `max` lines of `text`, saying how many were left out. */
export function firstLines(text: string, max: number, hint = ''): string {
  const lines = text.split('\n').filter((line) => line !== '');
  if (lines.length <= max) return lines.join('\n');
  return `${lines.slice(0, max).join('\n')}\n[${lines.length - max} more${hint ? `; ${hint}` : ''}]`;
}
