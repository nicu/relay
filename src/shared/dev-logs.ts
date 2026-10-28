// Debug logs for development builds (the Logs page, docs/commands.md › Logs).
// Main-side features write them with `context.log`; they live in memory only
// and are never kept, nor written at all in packaged builds.

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface LogEntry {
  /** Increasing from 1 for the app's run. */
  id: number;
  /** Epoch ms. */
  at: number;
  level: LogLevel;
  /** The feature that wrote it, dotted (`sync`, `rules`, `mail.sync`). */
  scope: string;
  message: string;
  /** Anything JSON can hold; what it can't is written as text. */
  data?: unknown;
}

export interface DevLogs {
  /** Development build: the Logs page and its commands exist. */
  enabled: boolean;
  /** The newest `LOG_LIMIT`, oldest first. */
  entries: LogEntry[];
}

/** How many entries the ring buffer holds. */
export const LOG_LIMIT = 2000;

/** Whether an entry passes a minimum level. */
export const atLeast = (level: LogLevel, min: LogLevel) =>
  LOG_LEVELS.indexOf(level) >= LOG_LEVELS.indexOf(min);

/** `{"a":1}` laid out as indented lines, for rows and the clipboard. */
export function dataLines(data: unknown): string[] {
  if (data === undefined) return [];
  return (JSON.stringify(data, null, 2) ?? String(data)).split('\n');
}

/** One entry as a line of text (Copy entry). */
export function entryText(entry: LogEntry): string {
  const line = `${new Date(entry.at).toISOString()} ${entry.level.toUpperCase()} [${entry.scope}] ${entry.message}`;
  return entry.data === undefined
    ? line
    : `${line}\n${dataLines(entry.data).join('\n')}`;
}
