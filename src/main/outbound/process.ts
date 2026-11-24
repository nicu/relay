// Programs main runs, in one place (docs/security.md): each by its name
// or path with an argument list, never through a shell, so nothing in an
// argument is run; no console window on Windows; a time limit. Reading a
// desktop setting (gsettings), marking a downloaded update (xattr), and
// building the demo's repository (git). The Assistant's code tools run
// their own, confined to a linked repository (assistant/tools/run.ts).

import { execFile, spawnSync } from 'node:child_process';

export interface ProcessOptions {
  cwd?: string;
  /** Added to the app's environment. */
  env?: Record<string, string>;
  /** Milliseconds before it is stopped (default 10 seconds). */
  timeout?: number;
}

/** What a program left: its exit status (null when stopped) and its output. */
export interface ProcessResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

const optionsOf = (options: ProcessOptions) => ({
  cwd: options.cwd,
  env: options.env ? { ...process.env, ...options.env } : process.env,
  timeout: options.timeout ?? 10_000,
  windowsHide: true,
  shell: false,
  encoding: 'utf8' as const,
});

/** Runs `file` with `args` and waits for it, off main's thread. */
export function runProcess(
  file: string,
  args: readonly string[],
  options: ProcessOptions = {},
): Promise<ProcessResult> {
  return new Promise((resolve) => {
    execFile(file, args, optionsOf(options), (error, stdout, stderr) => {
      const code = (error as { code?: unknown } | null)?.code;
      resolve({
        status: error ? (typeof code === 'number' ? code : null) : 0,
        stdout: String(stdout),
        stderr: String(stderr),
      });
    });
  });
}

/**
 * The same, holding main until it ends: only where nothing else runs yet
 * (seeding the demo before its first window).
 */
export function runProcessSync(
  file: string,
  args: readonly string[],
  options: ProcessOptions = {},
): ProcessResult {
  const result = spawnSync(file, args, optionsOf(options));
  return {
    status: result.status,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? ''),
  };
}
