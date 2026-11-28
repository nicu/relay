// Field tools: one field of an issue, or several in one call, by name. On a
// draft issue they run at once for any caller, read-only too: nothing of a
// draft reaches Jira until the user publishes it.

import { z } from 'zod';
import type { EditableField } from '../../../shared/data/mutations';
import {
  fieldChange,
  fieldNow,
  quote,
  sameName,
  type GivenFieldValue,
} from '../../../shared/issue-choices';
import { runQuery } from '../../data/queries';
import type { McpCaller, McpToolDef, McpToolResult } from '../types';
import { details, whoIs, write } from './issue-helpers';
import { fail, issueKey, ok, tool, type McpToolDeps } from './shared';
import { errorMessage } from '../../../shared/errors';

/** A field's new value, as set_field and set_fields take it. */
const fieldInput = z
  .union([z.string(), z.array(z.string()), z.number(), z.null()])
  .describe('The new value, or null to clear it.');

/** Several fields at once: by name, each with its value. */
export const fieldsInput = z
  .record(z.string(), fieldInput)
  .describe(
    'Fields by name (as set_field takes them, rich-text ones by name too) and their values: {"priority": "High", "labels": ["api"], "points": 3, "Testing instructions": "1. …"}.',
  );

const FIELDS = [
  'summary',
  'description',
  'labels',
  'duedate',
  'priority',
  'points',
  'epic',
  'sprint',
  'startDate',
  'reporter',
  'fixVersions',
] as const satisfies readonly EditableField[];

const FIELD_NAMES: Record<EditableField, string> = {
  summary: 'title',
  description: 'description',
  labels: 'labels',
  duedate: 'due date',
  priority: 'priority',
  points: 'story points',
  epic: 'epic',
  sprint: 'sprint',
  startDate: 'start date',
  reporter: 'reporter',
  fixVersions: 'fix versions',
};

/**
 * A rich-text custom field (Testing instructions), by its name or id: the
 * issue's own edit screen's, else the site's (a draft has no screen yet).
 */
function setRichField(
  deps: McpToolDeps,
  caller: McpCaller,
  key: string,
  asked: string,
  value: unknown,
) {
  const own = runQuery(deps.queries, 'issueRichFields', { key }).data;
  const site = runQuery(deps.queries, 'richTextFields', {}).data;
  const field = [...own, ...site].find(
    (f) => f.id === asked || sameName(f.name, asked),
  );
  if (!field) {
    throw new Error(
      `No field "${asked}". It takes ${FIELDS.join(', ')}${site.length ? `, or a rich-text field: ${site.map((f) => f.name).join(', ')}` : ''}.`,
    );
  }
  if (value !== null && typeof value !== 'string') {
    throw new Error(`${field.name} takes Markdown text, or null.`);
  }
  const text = value === null || !value.trim() ? null : value;
  return write(
    deps,
    caller,
    {
      tool: 'set_field',
      args: { key, field: asked, value },
      call: {
        mutation: 'issueSetField',
        params: { key, field: field.id, value: text },
      },
      summary: text
        ? `Set the ${field.name} of ${key}: ${quote(text)}`
        : `Clear the ${field.name} of ${key}`,
    },
    () => ({ key, field: field.name, value: text }),
  );
}

/** What a field's value is looked up in, asked for only when it's needed. */
async function choicesFor(
  deps: McpToolDeps,
  key: string,
  field: EditableField,
  value: GivenFieldValue,
) {
  if (value === null) return {};
  if (field === 'sprint') {
    const read = await deps.commands.run('issues.sprintChoices', { key }, null);
    return { sprints: read?.sprints ?? [] };
  }
  if (field === 'fixVersions') {
    const read = await deps.commands.run(
      'issues.versionChoices',
      { key },
      null,
    );
    return { versions: read?.versions ?? [] };
  }
  return {};
}

/**
 * One field of an issue, as set_field takes it (a built-in field or a
 * rich-text one by name): set_field, set_fields, create_issue_draft.
 */
async function setOneField(
  deps: McpToolDeps,
  caller: McpCaller,
  key: string,
  asked: string,
  value: GivenFieldValue,
): Promise<McpToolResult> {
  const issue = details(deps, key);
  const { key: upper } = issue.issue;
  if (!(FIELDS as readonly string[]).includes(asked)) {
    return setRichField(deps, caller, upper, asked, value);
  }
  const field = asked as (typeof FIELDS)[number];
  const resolved = fieldChange(issue, field, value, {
    ...(await choicesFor(deps, upper, field, value)),
    who: (id) => whoIs(deps, issue, id),
  });
  const name = FIELD_NAMES[field];
  return write(
    deps,
    caller,
    {
      tool: 'set_field',
      args: { key: upper, field, value },
      call: {
        mutation: 'issueSetField',
        params: { key: upper, field, value: resolved?.value ?? null },
      },
      summary: resolved
        ? `Set the ${name} of ${upper} to ${resolved.shown}`
        : `Clear the ${name} of ${upper}`,
    },
    () => {
      const fresh = details(deps, upper);
      return {
        key: upper,
        field,
        value: fieldNow(fresh, field),
        pending: fresh.pendingFields.fields[field],
      };
    },
  );
}

/** Several fields of one issue, in order; each one's outcome. */
export async function setManyFields(
  deps: McpToolDeps,
  caller: McpCaller,
  key: string,
  fields: Record<string, GivenFieldValue>,
) {
  const results: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(fields)) {
    const result = await setOneField(deps, caller, key, field, value).catch(
      (error: unknown) => fail(errorMessage(error)),
    );
    results[field] = result.ok ? result.data : { error: result.error };
  }
  return results;
}

export function fieldTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'set_field',
      calls: ['issueSetField', 'issues.sprintChoices'],
      // Any caller on a draft; on others it needs write mode (in `write`).
      description:
        "Changes one field of an issue: `summary` (the title), `description` (Markdown), `labels` (a list, or one string split on spaces and commas), `duedate` (YYYY-MM-DD), `priority` (name or id, from get_issue's `priorityChoices`), `points` (story points, a number), `epic` (key or name, from `epicChoices`) or `sprint` (an open sprint's name or id; null: the backlog), `startDate` (YYYY-MM-DD), `reporter` (an account id, from find_people) or `fixVersions` (a list of the project's version names or ids; replaces them); or a rich-text field by its name or id (Testing instructions, Acceptance criteria: Markdown). null clears it (not the title). Changes the app at once and syncs to Jira in the background. May wait for approval; on a draft issue (D-1, D-2…) it just changes the draft, so fill a draft's fields with it.",
      input: {
        key: issueKey,
        field: z
          .string()
          .min(1)
          .describe(
            `Which field: ${FIELDS.join(', ')}, or a rich-text field's name or id.`,
          ),
        value: fieldInput,
      },
      run: ({ key, field, value }, caller) =>
        setOneField(deps, caller, key, field, value),
    }),

    tool({
      name: 'set_fields',
      calls: ['issueSetField', 'issues.sprintChoices'],
      // As set_field: any caller on a draft; others need write mode.
      description:
        "Changes several fields of one issue in one call, each as set_field takes it (title, description, labels, priority, points, epic, sprint, dates, reporter, fix versions, rich-text fields by name). Prefer it to several set_field calls. Returns each field's outcome; one that can't be set doesn't stop the others. On a draft issue (D-1, D-2…) they just change the draft; on others each may wait for approval.",
      input: { key: issueKey, fields: fieldsInput },
      run: async ({ key, fields }, caller) => {
        const upper = details(deps, key).issue.key;
        return ok({
          key: upper,
          fields: await setManyFields(
            deps,
            caller,
            upper,
            fields as Record<string, GivenFieldValue>,
          ),
        });
      },
    }),
  ];
}
