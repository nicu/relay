// A coding agent's process, spoken to in JSON lines: one object a line on
// its stdin, one a line on its stdout. Nothing of the user's or of Jira is
// on its command line. Stopped with the turn.

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

/** Its stderr is kept this far, for the reason it failed. */
const STDERR_KEPT = 2000;

export interface LineProcess {
  /** Sends one object as a line. */
  send(message: unknown): void;
  /** Its last words on stderr, for a failure. */
  stderr(): string;
  /** Resolves with its exit code once it's gone. */
  closed: Promise<number | null>;
  /** Ends it (its stdin closed, then killed). */
  end(): void;
}

export function startLines(
  path: string,
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    signal: AbortSignal;
    onLine(message: Record<string, unknown>): void;
    onError(error: Error): void;
  },
): LineProcess {
  const child = spawn(path, args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    signal: options.signal,
    windowsHide: true,
    shell: false,
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-STDERR_KEPT);
  });
  // A process that exits before reading all of it is not an error here.
  child.stdin.on('error', () => {});
  createInterface({ input: child.stdout }).on('line', (line) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      // Not a message (a warning it printed): nothing to read.
      return;
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      options.onLine(parsed as Record<string, unknown>);
  });
  const closed = new Promise<number | null>((resolve) => {
    child.on('error', (error) => {
      options.onError(error);
      resolve(null);
    });
    child.on('close', (code) => resolve(code));
  });
  return {
    send: (message) => {
      if (child.stdin.writable)
        child.stdin.write(`${JSON.stringify(message)}\n`);
    },
    stderr: () => stderr.trim(),
    closed,
    end: () => {
      child.stdin.end();
      if (child.exitCode === null) child.kill();
    },
  };
}
