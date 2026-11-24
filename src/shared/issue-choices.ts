// What a name or an id means on an issue: a status, a priority, an epic, a
// person, a field's new value. Whoever takes words from outside the app (MCP
// tools, plugins) resolves them the same way against the issue's details.

import type { EditableField } from './data/models';
import type { IssueDetails } from './data/queries';
import { isIssueKey } from './issue-key';

/** Names as a person types them: case and outer spaces don't count. */
export const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** The choice with this id or name (a status, a priority, a sprint, a version). */
export const byIdOrName = <T extends { id: string | number; name: string }>(
  choices: readonly T[],
  wanted: string,
) =>
  choices.find(
    (choice) => String(choice.id) === wanted || sameName(choice.name, wanted),
  );

/** `“first words…”` for a summary. */
export const quote = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return `“${line.length > 60 ? `${line.slice(0, 59)}…` : line}”`;
};

/** Someone's name, as the issue mentions them (assignee, reporter, authors). */
export const nameOnIssue = (issue: IssueDetails, accountId: string) =>
  [
    issue.assignee,
    issue.reporter,
    ...issue.comments.map((c) => c.author),
    ...issue.worklogs.map((w) => w.author),
  ].find((person) => person?.id === accountId)?.name;

/** A field's value as the issue shows it now. */
export function fieldNow(issue: IssueDetails, field: EditableField) {
  switch (field) {
    case 'summary':
      return issue.issue.summary;
    case 'description':
      return issue.description;
    case 'labels':
      return issue.labels;
    case 'duedate':
      return issue.dueDate ?? null;
    case 'priority':
      return issue.priority ?? null;
    case 'points':
      return issue.points?.value ?? null;
    case 'epic':
      return issue.issue.epic ?? null;
    case 'sprint':
      return issue.sprint ?? null;
    case 'startDate':
      return issue.startDate ?? null;
    case 'reporter':
      return issue.reporter ?? null;
    case 'fixVersions':
      return issue.fixVersions;
  }
}

export type GivenFieldValue = string | string[] | number | null;

type GivenValue = Exclude<GivenFieldValue, null>;

/** What a field can resolve against, read before asking. */
export interface FieldChoices {
  /** The issue's open sprints. */
  sprints?: readonly { id: number; name: string }[];
  /** The project's versions. */
  versions?: readonly { id: string; name: string }[];
  /** How to word someone, by account id. */
  who: (accountId: string) => string;
}

/** A field's new value, and how a summary words it. */
export interface FieldChange {
  value: string | string[] | number;
  shown: string;
}

const asGiven = (field: EditableField, value: GivenValue): FieldChange => ({
  value,
  shown: Array.isArray(value)
    ? value.join(', ')
    : field === 'description'
      ? quote(String(value))
      : String(value),
});

function versionsChange(
  issue: IssueDetails,
  value: GivenValue,
  versions: NonNullable<FieldChoices['versions']>,
): FieldChange {
  const wanted = (Array.isArray(value) ? value : String(value).split(','))
    .map((v) => String(v).trim())
    .filter(Boolean);
  const found = wanted.map((w) => {
    const version = byIdOrName(versions, w);
    if (!version)
      throw new Error(
        `No version “${w}” for ${issue.issue.key}. Its versions: ${versions.map((v) => v.name).join(', ') || 'none known'}.`,
      );
    return version;
  });
  return {
    value: found.map((v) => v.id),
    shown: found.map((v) => v.name).join(', ') || 'none',
  };
}

function sprintChange(
  issue: IssueDetails,
  value: GivenValue,
  sprints: NonNullable<FieldChoices['sprints']>,
): FieldChange {
  const wanted = String(value).trim();
  const found = byIdOrName(sprints, wanted);
  if (!found) {
    throw new Error(
      `No open sprint “${wanted}” for ${issue.issue.key}. Its sprints: ${sprints.map((s) => `${s.id} ${s.name}`).join(', ') || 'none known'}.`,
    );
  }
  return { value: found.id, shown: found.name };
}

function priorityChange(issue: IssueDetails, value: GivenValue): FieldChange {
  const wanted = String(value);
  const found = byIdOrName(issue.priorityChoices, wanted);
  if (!found) {
    throw new Error(
      `No priority “${wanted}” on this site. The priorities: ${issue.priorityChoices.map((p) => p.name).join(', ') || 'none known yet'}.`,
    );
  }
  return { value: found.id, shown: found.name };
}

/** One of the issue's epics by key or summary, else any issue's key. */
function epicChange(issue: IssueDetails, value: GivenValue): FieldChange {
  const wanted = String(value).trim();
  const found = issue.epicChoices.find(
    (e) => sameName(e.key, wanted) || sameName(e.summary, wanted),
  );
  if (found)
    return { value: found.key, shown: `${found.key} ${found.summary}` };
  if (isIssueKey(wanted.toUpperCase()))
    return { value: wanted.toUpperCase(), shown: wanted.toUpperCase() };
  throw new Error(
    `No epic “${wanted}” for ${issue.issue.key}. Its epics: ${issue.epicChoices.map((e) => `${e.key} ${e.summary}`).join(', ') || 'none known'}; or give an epic’s key.`,
  );
}

function pointsChange(value: GivenValue): FieldChange {
  if (typeof value !== 'string') return asGiven('points', value);
  const points = Number(value);
  if (!Number.isFinite(points))
    throw new Error('Story points are a number, 0 or more.');
  return { value: points, shown: String(points) };
}

function reporterChange(
  value: GivenValue,
  who: FieldChoices['who'],
): FieldChange {
  const id = String(value).trim();
  return { value: id, shown: who(id) };
}

/**
 * A field's new value from what was given: priority, epic and sprint by name
 * or id, the rest as it is. Null clears the field. Throws a sentence naming
 * the choices when nothing fits.
 */
export function fieldChange(
  issue: IssueDetails,
  field: EditableField,
  value: GivenFieldValue,
  choices: FieldChoices,
): FieldChange | null {
  if (value === null || value === '') return null;
  switch (field) {
    case 'fixVersions':
      return versionsChange(issue, value, choices.versions ?? []);
    case 'sprint':
      return sprintChange(issue, value, choices.sprints ?? []);
    case 'priority':
      return priorityChange(issue, value);
    case 'epic':
      return epicChange(issue, value);
    case 'reporter':
      return reporterChange(value, choices.who);
    case 'points':
      return pointsChange(value);
    default:
      return asGiven(field, value);
  }
}
