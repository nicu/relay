// Fields a project's edit screen doesn't have, as Jira's refusals taught
// Relay (docs/data-layer.md › Outbox › Off the screen): a change to one is
// undone, and menus stop offering it there. Pure.

/** By project key, the fields (`reporter`, `duedate`, …) it can't set. */
export type OffScreen = Readonly<Record<string, readonly string[]>>;

/** The project of an issue key (`PAY-995` → `PAY`). */
export const projectOfKey = (key: string) => key.slice(0, key.lastIndexOf('-'));

/** Whether an issue's screen is known to lack the field. */
export const isOffScreen = (
  off: OffScreen | undefined,
  key: string,
  field: string,
) => !!off?.[projectOfKey(key)]?.includes(field);

/** What's known once the issue's screen turned the field down. */
export function withOffScreen(
  off: OffScreen | undefined,
  key: string,
  field: string,
): OffScreen {
  const project = projectOfKey(key);
  const fields = off?.[project] ?? [];
  return fields.includes(field)
    ? { ...off }
    : { ...off, [project]: [...fields, field] };
}
