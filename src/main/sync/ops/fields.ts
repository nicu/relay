// `field`: one Jira field's edit, in the app's shapes until it's pushed.

import { adfMarkdown } from '../../../shared/adf';
import {
  RELEASES_LIST,
  epicList,
  releaseList,
} from '../../../shared/data/queries';
import { releaseKey } from '../../../shared/release-readiness';
import { topics } from '../../../shared/data/topics';
import { isRichFieldId } from '../../../shared/rich-fields';
import {
  editField,
  isSprintValue,
  readField,
  sameFieldValue,
  type FieldValue,
} from '../../jira/issue-edits';
import { withSprint } from '../../jira/sprints';
import { resolveMedia } from './media';
import { excerpt, patchRow, rawFieldsOf } from './shared';
import type { KindImpl, OpContext } from './types';

/** Jira's value moved since the op was made: the user decides. */
export class FieldConflict extends Error {
  constructor(readonly theirs: FieldValue) {
    super('Changed in Jira since you edited it.');
  }
}

/** What a field edit says in the list of changes. */
function fieldLabel(field: string, value: FieldValue, custom: string | null) {
  const text = (v: FieldValue) => {
    if (v === null || v === '') return 'none';
    if (Array.isArray(v)) {
      return (
        v
          .map((item) => (typeof item === 'string' ? item : item.name))
          .join(', ') || 'none'
      );
    }
    if (typeof v !== 'object') return String(v);
    if ('name' in v) return v.name;
    return 'summary' in v ? v.summary : 'text';
  };
  switch (field) {
    case 'summary':
      return `Title: “${excerpt(String(value ?? ''))}”`;
    case 'description':
      return 'Description edited';
    case 'labels':
      return `Labels: ${text(value)}`;
    case 'duedate':
      return value ? `Due ${value}` : 'Due date removed';
    case 'priority':
      return `Priority: ${text(value)}`;
    case 'parent':
      return value && typeof value === 'object' && 'summary' in value
        ? `Epic: ${value.summary}`
        : 'Epic removed';
    case 'reporter':
      return `Reporter: ${text(value)}`;
    case 'fixVersions':
      return `Fix versions: ${text(value)}`;
    default:
      if (isSprintValue(value))
        return value.sprintId === null
          ? 'Moved to the backlog'
          : `Sprint: ${value.name}`;
      // A rich-text field (Testing instructions), like the description.
      if (value && typeof value === 'object' && 'type' in value)
        return `${custom ?? 'Field'} edited`;
      return `${custom ?? field}: ${text(value)}`;
  }
}

/** The releases' lists these fix versions put an issue on. */
const releaseListsOf = (value: FieldValue) =>
  (Array.isArray(value) ? value : []).flatMap((item) =>
    typeof item === 'object' ? [releaseList(releaseKey(item.name))] : [],
  );

/**
 * A field's value in the local rows: the summary column, the stored
 * description or rich-text field, or the issue's raw fields.
 */
export function setField(
  { issues, issueDetails }: Pick<OpContext, 'issues' | 'issueDetails'>,
  key: string,
  field: string,
  value: FieldValue,
) {
  if (isRichFieldId(field) && issueDetails.richFields(key)) {
    const adf =
      value && typeof value === 'object' && 'type' in value ? value : null;
    issueDetails.setRichField(key, field, {
      md: adf ? adfMarkdown(adf) : typeof value === 'string' ? value : '',
      adf,
    });
    // Kept in the raw fields too (the testing instructions field).
    if (!(field in rawFieldsOf(issues, key))) return;
  }
  if (field === 'description') {
    const adf =
      value && typeof value === 'object' && 'type' in value ? value : undefined;
    issueDetails.setDescription(
      key,
      adf ? adfMarkdown(adf) : typeof value === 'string' ? value : '',
      adf,
    );
    return;
  }
  patchRow(issues, key, (row, fields) => {
    if (field === 'summary') row.summary = String(value ?? '');
    if (field === 'reporter') {
      fields.reporter =
        value && typeof value === 'object' && 'accountId' in value
          ? {
              accountId: value.accountId,
              displayName: value.name,
              avatarUrls: value.avatarUrl
                ? { '48x48': value.avatarUrl }
                : undefined,
            }
          : null;
      return;
    }
    if (field === 'fixVersions') {
      // It moves between its releases' pages, as Jira would list it, and
      // stays on one when no other list would keep its row.
      const lists = releaseListsOf(value);
      for (const list of lists) issues.joinList(list, key);
      for (const list of issues.listsHolding(key, releaseList(''))) {
        if (!lists.includes(list) && issues.listsHolding(key, '').length > 1)
          issues.leaveList(list, key);
      }
      fields.fixVersions = (Array.isArray(value) ? value : []).flatMap(
        (item) =>
          typeof item === 'object'
            ? [{ id: item.versionId, name: item.name }]
            : [],
      );
      return;
    }
    if (field === 'parent') {
      // Only epics are offered as a parent here.
      const epic =
        value && typeof value === 'object' && 'key' in value ? value : null;
      // It moves to its new epic's page, as Jira would list it (a
      // draft's or new issue's only way there: Jira's list leaves it out,
      // and this goes back over each refresh with the create's ops). It
      // stays on the old one when no other list would keep its row.
      if (epic) issues.joinList(epicList(epic.key), key);
      if (
        row.epic_key &&
        row.epic_key !== epic?.key &&
        issues.listsHolding(key, '').length > 1
      ) {
        issues.leaveList(epicList(row.epic_key), key);
      }
      row.epic_key = epic?.key ?? null;
      row.epic_summary = epic?.summary ?? null;
      fields.parent = epic
        ? {
            key: epic.key,
            fields: {
              summary: epic.summary,
              issuetype: { name: 'Epic', hierarchyLevel: 1 },
            },
          }
        : null;
      return;
    }
    if (isSprintValue(value)) {
      fields[field] = withSprint(fields[field], value);
      return;
    }
    fields[field] =
      field === 'priority' && value && typeof value === 'object'
        ? { ...(fields.priority as object | undefined), ...value }
        : value;
  });
}

export const fieldKinds = (ctx: OpContext): Record<'field', KindImpl> => ({
  field: {
    label: (op) =>
      fieldLabel(
        op.target,
        op.payload as FieldValue,
        ctx.fieldName?.(op.target) ?? null,
      ),
    apply: (op) =>
      setField(ctx, op.issueKey, op.target, op.payload as FieldValue),
    revert: (op) =>
      setField(ctx, op.issueKey, op.target, op.base as FieldValue),
    // A new epic moves it between the epics' pages, a fix version between
    // the releases' (the one it left holds it no more, so says nothing).
    topics: (op) => {
      if (op.target === 'fixVersions')
        return [
          ...[op.payload, op.base].flatMap((value) =>
            releaseListsOf(value as FieldValue).map(topics.list),
          ),
          topics.list(RELEASES_LIST),
        ];
      return op.target === 'parent'
        ? [op.payload, op.base].flatMap((value) =>
            value && typeof value === 'object' && 'key' in value
              ? [topics.list(epicList(String(value.key)))]
              : [],
          )
        : [];
    },
    push: async (client, op) => {
      const mine = op.payload as FieldValue;
      const theirs = await readField(client, op.issueKey, op.target);
      if (!sameFieldValue(op.target, theirs, mine)) {
        // Someone else changed it since: never overwrite unasked.
        if (!sameFieldValue(op.target, theirs, op.base as FieldValue)) {
          throw new FieldConflict(theirs);
        }
        await editField(
          client,
          op.issueKey,
          op.target,
          op.target === 'description' || isRichFieldId(op.target)
            ? await resolveMedia(ctx, client, mine)
            : mine,
        );
      }
      ctx.outbox.remove(op.id);
    },
  },
});
