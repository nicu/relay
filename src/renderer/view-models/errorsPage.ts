// The Errors page's rows and filter (docs/data-layer.md › Error log): what
// each source looks like. What an error says and what can be done about it
// are `shared/errors.ts`'s.

import { commandTitle } from './commandEntry';
import {
  formatAge,
  formatDayClock,
  type TimeFormat,
} from '../../shared/format';
import {
  ERROR_SOURCE_LABELS,
  errorActions,
  errorFacts,
  type ErrorEntry,
  type ErrorSource,
} from '../../shared/errors';
import type { PlainCommandId } from '../../shared/commands';
import type { IconName, IconTone, SegmentedOption } from '../primitives';

export type ErrorsFilter = 'all' | ErrorSource;

/** The sources the filter offers: those that record today. */
export const ERROR_FILTERS: readonly SegmentedOption<ErrorsFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'outbox', label: 'Jira' },
  { value: 'sync', label: 'Sync' },
  { value: 'plugin', label: 'Plugins' },
  { value: 'assistant', label: 'Assistant' },
  { value: 'mcp', label: 'MCP' },
  { value: 'outbound', label: 'Links' },
  { value: 'data', label: 'Data' },
  { value: 'search', label: 'Search' },
  { value: 'notification', label: 'Notifications' },
];

const ICONS: Record<ErrorSource, IconName> = {
  outbox: 'refused',
  sync: 'sync',
  plugin: 'plug',
  assistant: 'sparkle',
  mcp: 'database',
  outbound: 'link',
  rules: 'flow',
  auth: 'lock',
  data: 'database',
  search: 'search',
  notification: 'bell',
};

/** One row: the source's icon, red while failing, the issue, what was said, when. */
export function errorRowView(
  entry: ErrorEntry,
  now: number,
  timeFormat: TimeFormat,
) {
  return {
    id: entry.id,
    icon: ICONS[entry.source],
    tone: (entry.resolution ? 'faint' : 'bad') as IconTone,
    issueKey: entry.key,
    message: entry.message,
    source:
      entry.count > 1
        ? `${ERROR_SOURCE_LABELS[entry.source]} ×${entry.count}`
        : ERROR_SOURCE_LABELS[entry.source],
    age: formatAge(entry.lastAt, now),
    when: formatDayClock(entry.lastAt, timeFormat),
    resolved: entry.resolution !== null,
  };
}

/** The detail pane's facts, the first one when it happened. */
export function errorDetailFacts(entry: ErrorEntry, timeFormat: TimeFormat) {
  return [
    {
      label: 'When',
      value: formatDayClock(entry.at, timeFormat),
    },
    ...errorFacts(entry).map(([label, value]) => ({ label, value })),
  ];
}

export const errorsFilterSource = (filter: ErrorsFilter) =>
  filter === 'all' ? null : filter;

/**
 * The panel toolbar's buttons for an error: what can be done about it,
 * each the command that acts on the open error.
 */
export function errorTools(entry: ErrorEntry) {
  const can = errorActions(entry);
  const tools: { icon: IconName; label: string; command: PlainCommandId }[] =
    [];
  if (can.issue) {
    tools.push({
      icon: 'external',
      label: `Open ${can.issue}`,
      command: 'errors.openIssue',
    });
  }
  if (can.opId !== null) {
    tools.push(
      {
        icon: 'refused',
        label: commandTitle('errors.retryChange'),
        command: 'errors.retryChange',
      },
      {
        icon: 'trash',
        label: commandTitle('errors.discardChange'),
        command: 'errors.discardChange',
      },
    );
  }
  if (can.plugin) {
    tools.push({
      icon: 'plug',
      label: commandTitle('errors.restartPlugin'),
      command: 'errors.restartPlugin',
    });
  }
  tools.push(
    {
      icon: 'copy',
      label: commandTitle('errors.copySelected'),
      command: 'errors.copySelected',
    },
    {
      icon: 'trash',
      label: commandTitle('errors.deleteSelected'),
      command: 'errors.deleteSelected',
    },
  );
  return tools;
}
