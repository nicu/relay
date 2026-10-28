import {
  atLeast,
  dataLines,
  type LogEntry,
  type LogLevel,
} from '../../shared/dev-logs';
import type { TreeNode } from '../containers/VirtualTreeContainer';
import type { DotTone } from '../primitives';
import type { LogsGrouping } from '../presenters/LogsHeaderPresenter';

export type LogNode =
  | { kind: 'scope'; scope: string; count: number }
  | { kind: 'entry'; entry: LogEntry; showScope: boolean }
  | { kind: 'line'; text: string };

export const LEVEL_TONES: Record<LogLevel, DotTone> = {
  debug: 'muted',
  info: 'info',
  warn: 'turn',
  error: 'bad',
};

export const LEVEL_LABELS: Record<LogLevel, string> = {
  debug: 'All Levels',
  info: 'Info and Above',
  warn: 'Warnings and Errors',
  error: 'Errors Only',
};

export const scopeKey = (scope: string) => `scope:${scope}`;
export const entryKey = (entry: LogEntry) => `entry:${entry.id}`;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** `14:03:21.482`: a log's time to the millisecond. */
export function logTime(at: number) {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

function entryNode(entry: LogEntry, showScope: boolean): TreeNode<LogNode> {
  const key = entryKey(entry);
  return {
    key,
    item: { kind: 'entry', entry, showScope },
    children: dataLines(entry.data).map((text, i) => ({
      key: `${key}:${i}`,
      item: { kind: 'line', text },
    })),
  };
}

/** The entries shown, newest first: at or above `level`, scopes not hidden. */
export function shownEntries(
  entries: readonly LogEntry[],
  level: LogLevel,
  hidden: readonly string[],
): LogEntry[] {
  return entries
    .filter((e) => atLeast(e.level, level) && !hidden.includes(e.scope))
    .reverse();
}

/**
 * The Logs tree: by scope (by name, so groups stay put as entries come in;
 * each newest first), or the entries alone; an entry with data unfolds into
 * its lines.
 */
export function logTree(
  entries: readonly LogEntry[],
  grouping: LogsGrouping,
): TreeNode<LogNode>[] {
  if (grouping === 'flat') return entries.map((e) => entryNode(e, true));
  const byScope = new Map<string, LogEntry[]>();
  for (const entry of entries) {
    const list = byScope.get(entry.scope);
    if (list) list.push(entry);
    else byScope.set(entry.scope, [entry]);
  }
  return [...byScope]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([scope, list]) => ({
      key: scopeKey(scope),
      item: { kind: 'scope', scope, count: list.length },
      children: list.map((e) => entryNode(e, false)),
    }));
}

/** Every scope written to, by name. */
export const logScopes = (entries: readonly LogEntry[]) =>
  [...new Set(entries.map((e) => e.scope))].sort();
