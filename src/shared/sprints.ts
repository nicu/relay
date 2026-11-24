// The sprint field's value as Jira stores it on an issue (a list of its
// sprint objects), read the app's way: pure, so main's reads, the read
// worker and the sync share it (jira/sprints.ts asks Jira for sprints).

/**
 * A sprint as the app keeps it, and the sprint field's value in a field
 * edit: `sprintId` null is the backlog (no open sprint).
 */
export interface SprintRef {
  sprintId: number | null;
  name: string;
  /** `active` or `future`. */
  state?: string;
}

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** One of Jira's sprint objects (the field's or the Agile API's). */
function sprintRef(value: unknown): SprintRef | null {
  if (!isObject(value)) return null;
  const id = Number(value.id);
  if (!Number.isFinite(id) || typeof value.name !== 'string') return null;
  return {
    sprintId: id,
    name: value.name,
    state: String(value.state ?? '').toLowerCase(),
  };
}

const isOpen = (sprint: SprintRef) =>
  sprint.state === 'active' || sprint.state === 'future';

/** True for the sprint field's value: a list of Jira's sprint objects. */
export function isSprintList(value: unknown): value is unknown[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => isObject(item) && 'state' in item && 'name' in item)
  );
}

/** The open sprint (active, else future) in a sprint field's value; else none. */
export function openSprintOf(value: unknown): SprintRef | null {
  const sprints = (Array.isArray(value) ? value : [])
    .map(sprintRef)
    .filter((sprint): sprint is SprintRef => !!sprint && isOpen(sprint));
  return (
    sprints.find((sprint) => sprint.state === 'active') ?? sprints[0] ?? null
  );
}

/** The open sprint's start and end days (YYYY-MM-DD), as far as Jira set them. */
export function openSprintDatesOf(value: unknown): {
  start?: string;
  end?: string;
} {
  const open = openSprintOf(value);
  const found = (Array.isArray(value) ? value : []).find(
    (item) => isObject(item) && Number(item.id) === open?.sprintId,
  ) as Fields | undefined;
  const day = (date: unknown) =>
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)
      ? date.slice(0, 10)
      : undefined;
  return { start: day(found?.startDate), end: day(found?.endDate) };
}

/**
 * The sprint field's value with the issue moved to `to` (none: the
 * backlog): the closed sprints it was in stay, as Jira keeps them.
 */
export function withSprint(value: unknown, to: SprintRef): unknown[] {
  const closed = (Array.isArray(value) ? value : []).filter((item) => {
    const sprint = sprintRef(item);
    return !sprint || !isOpen(sprint);
  });
  return to.sprintId === null
    ? closed
    : [...closed, { id: to.sprintId, name: to.name, state: to.state }];
}

/** Open sprints, active first, then by name; each once. */
export function openSprints(values: unknown[]): SprintRef[] {
  const seen = new Map<number, SprintRef>();
  for (const value of values) {
    const sprint = sprintRef(value);
    if (sprint?.sprintId != null && isOpen(sprint))
      seen.set(sprint.sprintId, sprint);
  }
  return [...seen.values()].sort(
    (a, b) =>
      Number(b.state === 'active') - Number(a.state === 'active') ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}
