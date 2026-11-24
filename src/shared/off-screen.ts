// Fields a project's edit screen doesn't have, as Jira's refusals taught
// Relay (docs/data-layer.md › Outbox › Off the screen): a change to one is
// undone, and menus stop offering it there. Pure.

import { issueKeyProject } from './issue-key';

/** By project key, the fields (`reporter`, `duedate`, …) it can't set. */
export type OffScreen = Readonly<Record<string, readonly string[]>>;

/** Whether an issue's screen is known to lack the field. */
export const isOffScreen = (
  off: OffScreen | undefined,
  key: string,
  field: string,
) => !!off?.[issueKeyProject(key)]?.includes(field);

/** What's known once the issue's screen turned the field down. */
export function withOffScreen(
  off: OffScreen | undefined,
  key: string,
  field: string,
): OffScreen {
  const project = issueKeyProject(key);
  const fields = off?.[project] ?? [];
  return fields.includes(field)
    ? { ...off }
    : { ...off, [project]: [...fields, field] };
}
