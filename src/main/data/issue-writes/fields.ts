// One of an issue's fields, through the outbox: the typed value checked and
// shaped as the field keeps it.

import type {
  EditableField,
  FieldEdit,
  MutationParams,
} from '../../../shared/data/mutations';
import { markdownAdf } from '../../../shared/markdown-adf';
import { isRichFieldId, type RichFieldId } from '../../../shared/rich-fields';
import type { AdfDoc } from '../../../shared/rich-text';
import {
  fromJira,
  sameFieldValue,
  type FieldValue,
} from '../../jira/issue-edits';
import { attachHeld, detachFiles, type AttachedFile } from './attachments';
import {
  richText,
  type IssueMutations,
  type IssueWriteContext,
} from './context';

export const FIELD_NAMES: Record<EditableField, string> = {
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

/** Null, or the empty text an untyped caller clears a field with. */
const cleared = (value: unknown): value is null | '' =>
  value === null || value === '';

/** An edit of a field the app edits: not a rich-text custom field. */
type BuiltInEdit = Extract<FieldEdit, { field: EditableField }>;

/** An edit of a rich-text custom field (shared/rich-fields.ts). */
const isRichEdit = <E extends FieldEdit>(
  edit: E,
): edit is Extract<E, { field: RichFieldId }> => isRichFieldId(edit.field);

/**
 * The typed value checked and shaped as the field keeps it. MCP and IPC
 * callers send it untyped, so each case still checks what it's given.
 */
const fieldValue = (
  deps: IssueWriteContext,
  key: string,
  { field, value }: BuiltInEdit,
): FieldValue => {
  switch (field) {
    case 'sprint': {
      if (cleared(value)) return { sprintId: null, name: '' };
      const project = deps.issues.byKeys([key]).get(key)?.projectKey ?? '';
      const found = deps
        .sprints(project)
        .find((sprint) => sprint.sprintId === Number(value));
      if (!found) throw new Error('That sprint isn’t open in this project.');
      return found;
    }
    case 'summary': {
      const text = String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) throw new Error('A title can’t be empty.');
      return text.slice(0, 255);
    }
    case 'description': {
      if (value === null) return null;
      const text =
        typeof value === 'object' && !Array.isArray(value) && 'type' in value
          ? richText(value)
          : richText(String(value));
      return text?.adf ?? null;
    }
    case 'labels': {
      // Jira's labels have no spaces: commas and spaces both separate.
      const list = (
        Array.isArray(value) ? value : String(value ?? '').split(/[\s,]+/)
      )
        .map((label) => label.trim())
        .filter(Boolean);
      return [...new Set(list)];
    }
    case 'duedate':
    case 'startDate': {
      if (cleared(value)) return null;
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new Error('A date is a day: YYYY-MM-DD.');
      return value;
    }
    case 'reporter': {
      if (cleared(value)) return null;
      if (typeof value === 'object' && 'id' in value && 'name' in value)
        return {
          accountId: value.id,
          name: value.name,
          avatarUrl: value.avatarUrl,
        };
      const id = String(value).trim();
      const me = deps.me();
      const known = me?.id === id ? me : deps.person(id);
      return {
        accountId: id,
        name: known?.name ?? id,
        avatarUrl: known?.avatarUrl,
      };
    }
    case 'fixVersions': {
      if (cleared(value)) return [];
      const project = deps.issues.byKeys([key]).get(key)?.projectKey ?? '';
      const known = deps.versions(project);
      const ids = Array.isArray(value) ? value : [String(value)];
      return [...new Set(ids)].map((id) => ({
        versionId: id,
        name: known.find((v) => v.versionId === id)?.name ?? id,
      }));
    }
    case 'priority': {
      if (cleared(value)) return null;
      const found = deps.priorities().find((p) => p.id === String(value));
      if (!found) throw new Error('That priority isn’t known for this site.');
      return found;
    }
    case 'epic': {
      if (cleared(value)) return null;
      const key = String(value).trim().toUpperCase();
      const epic = deps.issues.byKeys([key]).get(key);
      return { key, summary: epic?.summary ?? key };
    }
    case 'points': {
      if (cleared(value)) return null;
      const points = Number(value);
      if (!Number.isFinite(points) || points < 0)
        throw new Error('Story points are a number, 0 or more.');
      return points;
    }
  }
};

export function fieldMutations(
  deps: IssueWriteContext,
): Pick<IssueMutations, 'issueSetField'> {
  // A field's Jira id (story points: the site's field) and its value now,
  // as stored, in the app's shape.
  const fieldId = (key: string, field: EditableField) => {
    if (field === 'epic') return 'parent';
    if (field === 'sprint') {
      const id = deps.sprintField();
      if (!id)
        throw new Error('The sprint field isn’t known for this site yet.');
      return id;
    }
    if (field === 'startDate') {
      const id = deps.startDateField();
      if (!id) throw new Error('This site has no Start date field.');
      return id;
    }
    if (field !== 'points') return field;
    const id = deps.pointsField(key);
    if (!id) throw new Error('Story points aren’t known for this site yet.');
    return id;
  };
  const currentField = (key: string, id: string): FieldValue => {
    // A rich-text field as kept with the details (Jira's ADF, else its
    // Markdown); a custom field not kept there is in the raw fields.
    if (isRichFieldId(id)) {
      const value = deps.issueDetails.richFields(key)?.values[id];
      if (value) {
        if (!value.md.trim()) return null;
        return (value.adf as AdfDoc | null) ?? markdownAdf(value.md);
      }
    }
    if (id === 'description') {
      const details = deps.issueDetails.details(key);
      if (!details) return null;
      return (
        (details.adf as AdfDoc | undefined) ??
        (details.description ? markdownAdf(details.description) : null)
      );
    }
    const raw = deps.issues.withRaw(key)?.raw as
      | { fields?: Record<string, unknown> }
      | undefined;
    return fromJira(id, raw?.fields?.[id]);
  };
  const queueField = (
    key: string,
    id: string,
    value: FieldValue,
    files?: AttachedFile[],
  ) => {
    // Rich text (the description, Testing instructions): its pasted files.
    attachHeld(deps, key, value, files);
    return deps.outbox.enqueue({
      issueKey: key,
      kind: 'field',
      target: id,
      payload: value,
      base: currentField(key, id),
      origin: 'app',
    });
  };
  const fieldEdit = (params: MutationParams<'issueSetField'>) => {
    const key = params.key.trim().toUpperCase();
    const issue = deps.issues.byKeys([key]).get(key);
    if (!issue) throw new Error(`${key} isn’t stored.`);
    // Rich-text custom fields (shared/rich-fields.ts): queued like the
    // description, for a field the issue has (its edit screen, else a value
    // read from Jira).
    if (isRichEdit(params)) {
      const id = params.field;
      const stored = deps.issueDetails.richFields(key);
      const name =
        stored?.screen?.find((field) => field.id === id)?.name ??
        (stored && id in stored.values ? id : null);
      if (!name) throw new Error(`${key} has no rich-text field ${id}.`);
      const { value } = params;
      const isDoc =
        !!value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        'type' in value;
      if (value !== null && typeof value !== 'string' && !isDoc)
        throw new Error(`${name} takes rich text or Markdown.`);
      const text = value === null ? null : richText(value);
      return { key, id, value: text?.adf ?? null, name };
    }
    if (params.field === 'epic' && (issue.parent || issue.type === 'Epic')) {
      throw new Error(`${key} can’t be put in an epic.`);
    }
    if (params.field === 'sprint' && (issue.parent || issue.type === 'Epic')) {
      // A subtask goes with its parent; an epic isn't planned in sprints.
      throw new Error(`${key} can’t be put in a sprint.`);
    }
    return {
      key,
      id: fieldId(key, params.field),
      value: fieldValue(deps, key, params),
      name: FIELD_NAMES[params.field],
    };
  };

  return {
    issueSetField: {
      run: (params) => {
        const { key, id, value } = fieldEdit(params);
        queueField(key, id, value);
      },
      undoable: (params) => {
        const { key, id, value, name } = fieldEdit(params);
        if (sameFieldValue(id, currentField(key, id), value)) return null;
        const files: AttachedFile[] = [];
        return {
          label: `Change the ${name} of ${key}`,
          done: `Changed the ${name} of ${key}`,
          capture: () => {
            const before = currentField(key, id);
            return () => {
              queueField(key, id, before);
              detachFiles(deps, files);
            };
          },
          apply: () => void queueField(key, id, value, files),
        };
      },
    },
  };
}
