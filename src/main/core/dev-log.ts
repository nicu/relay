import { LOG_LIMIT, type LogEntry, type LogLevel } from '../../shared/dev-logs';
import type { StoreHub } from './stores';

type Write = (scope: string, message: string, data?: unknown) => void;

/**
 * Debug logging for main-side features (`context.log.debug('mail.sync',
 * 'Fetched envelopes', { count })`), shown live on the Logs page. Only in
 * development builds: in packaged ones every call does nothing.
 */
export interface DevLog {
  debug: Write;
  info: Write;
  warn: Write;
  error: Write;
  /** Empties the buffer. */
  clear(): void;
}

/** A store broadcast at most this often while entries pour in. */
const FLUSH_MS = 150;
/** Data longer than this as JSON is cut to its start, as text. */
const MAX_DATA_CHARS = 20_000;

/** What `data` becomes: JSON-safe (errors by their message and stack), bounded. */
function safeData(data: unknown): unknown {
  if (data === undefined) return undefined;
  try {
    const json = JSON.stringify(data, (_key, value: unknown) =>
      value instanceof Error
        ? { name: value.name, message: value.message, stack: value.stack }
        : typeof value === 'bigint'
          ? value.toString()
          : value,
    );
    if (json === undefined) return String(data);
    return json.length > MAX_DATA_CHARS
      ? `${json.slice(0, MAX_DATA_CHARS)}… (${json.length} chars)`
      : (JSON.parse(json) as unknown);
  } catch (error) {
    return `Unserialisable: ${(error as Error).message}`;
  }
}

/** The ring buffer behind `context.log`, published as the `dev.logs` store. */
export function createDevLog(stores: StoreHub, enabled: boolean): DevLog {
  stores.define('dev.logs', { enabled, entries: [] });
  let entries: LogEntry[] = [];
  let nextId = 1;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    timer = null;
    stores.set('dev.logs', { enabled, entries });
  };
  const write =
    (level: LogLevel): Write =>
    (scope, message, data) => {
      if (!enabled) return;
      const entry: LogEntry = {
        id: nextId++,
        at: Date.now(),
        level,
        scope,
        message,
        data: safeData(data),
      };
      entries = [...entries.slice(-(LOG_LIMIT - 1)), entry];
      timer ??= setTimeout(flush, FLUSH_MS);
    };

  return {
    debug: write('debug'),
    info: write('info'),
    warn: write('warn'),
    error: write('error'),
    clear: () => {
      entries = [];
      if (timer) clearTimeout(timer);
      flush();
    },
  };
}
