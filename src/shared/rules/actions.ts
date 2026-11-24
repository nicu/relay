// What a rule's Jira action means as a write. Its `set_field` holds a field's
// name and a value as typed in the editor; a write takes the app's shapes.

import type { IssueFields } from '../data/issue-models';
import type { FieldEdit } from '../data/mutations';

/** The fields a rule's `set_field` can set, with their values. */
export type RuleFieldEdit = Extract<
  FieldEdit,
  { field: 'summary' | 'description' | 'duedate' | 'labels' | 'priority' }
>;

const named = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, '');

/** A `set_field` action as `issueSetField`'s field and value, or says why not. */
export function ruleFieldValue(
  field: string,
  value: string,
  issue: Pick<IssueFields, 'labels' | 'priorityChoices'>,
): RuleFieldEdit {
  switch (named(field)) {
    case 'summary':
    case 'title':
      return { field: 'summary', value };
    case 'description':
      return { field: 'description', value };
    case 'duedate':
    case 'due':
      return { field: 'duedate', value: value.trim() || null };
    case 'labels':
    case 'label':
      return {
        field: 'labels',
        value: [...new Set([...issue.labels, value.trim()])],
      };
    case 'priority': {
      const choice = issue.priorityChoices.find(
        (one) => named(one.name) === named(value),
      );
      if (!choice) throw new Error(`No priority named ${value}.`);
      return { field: 'priority', value: choice.id };
    }
    default:
      throw new Error(`Rules can’t set ${field} yet.`);
  }
}
