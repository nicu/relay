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

/** What else a run gets: environment overrides and text for its stdin. */
export interface RunExtra {
  env?: Record<string, string>;
  input?: string;
}

/** Runs `file args` in `cwd`; never throws. */
export function run(
  file: string,
  args: string[],
  cwd: string,
  signal?: AbortSignal,
  extra: RunExtra = {},
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      {
        cwd,
        env: extra.env ? { ...process.env, ...extra.env } : process.env,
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
    if (extra.input != null) {
      // A child that exits before reading all of it is not an error here.
      child.stdin?.on('error', () => {});
      child.stdin?.end(extra.input);
    }
  });
}

/**
 * Every setting through which a linked repository's config could run a
 * program, overridden (command-line config wins over the repository's):
 * external diff, fsmonitor, hooks, pager, signature checks, submodule
 * diffs, and any transport. A partial clone fetches missing objects from
 * its remote on demand, running `remote.*.uploadpack`, `core.sshCommand` or
 * a remote helper; `protocol.allow=never` refuses every transport, so a
 * missing object is an error instead.
 */
export const SAFE_CONFIG = [
  '--no-pager',
  ...[
    'core.quotepath=off',
    'diff.external=',
    'diff.submodule=short',
    'core.fsmonitor=false',
    'core.hooksPath=/dev/null',
    'core.pager=cat',
    'core.sshCommand=false',
    'protocol.allow=never',
    'log.showSignature=false',
  ].flatMap((setting) => ['-c', setting]),
];

/**
 * The same through the environment, for what config can't say: no lazy
 * fetch of a partial clone's objects (git 2.44+; older ones still meet
 * `protocol.allow`), no prompts, no optional index writes.
 */
export const SAFE_ENV = {
  GIT_NO_LAZY_FETCH: '1',
  GIT_TERMINAL_PROMPT: '0',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_PAGER: 'cat',
};

/** Flags for anything that prints a diff: no external diff or textconv drivers. */
export const NO_DRIVERS = ['--no-ext-diff', '--no-textconv'];

/** `git args` in the repository; `input` goes to its stdin. */
export function git(
  repo: string,
  args: string[],
  signal?: AbortSignal,
  input?: string,
) {
  return run('git', [...SAFE_CONFIG, ...args], repo, signal, {
    env: SAFE_ENV,
    input,
  });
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
