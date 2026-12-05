// What the Skills page does to a skill, without the page: its rows, the
// edits its form makes, and the sentences it says about one.

import type { RichTextField } from './rich-fields';
import {
  fieldNamed,
  type Skill,
  type SkillScope,
  type SkillTarget,
} from './skills';

/** A row of the list: a skill, or the General heading. */
export type SkillListRow =
  | { kind: 'skill'; skill: Skill }
  | { kind: 'section'; title: string; count: number };

/**
 * The list: skills on one issue, then the general ones under their own
 * heading, as the Rules page sets rules for specific issues apart.
 * `shown` is the skills alone, in that order; `rows` the list's rows.
 */
export function skillListRows(skills: readonly Skill[]) {
  const issue = skills.filter((skill) => skill.scope === 'issue');
  const general = skills.filter((skill) => skill.scope === 'general');
  const row = (skill: Skill): SkillListRow => ({ kind: 'skill', skill });
  const rows: SkillListRow[] = [
    ...issue.map(row),
    ...(general.length > 0
      ? [{ kind: 'section' as const, title: 'General', count: general.length }]
      : []),
    ...general.map(row),
  ];
  return { shown: [...issue, ...general], rows };
}

/** A general skill has no issue to post to: its result is a note. */
export const scopeEdit = (scope: SkillScope): Partial<Skill> =>
  scope === 'general'
    ? { scope, target: { kind: 'note' }, needsCode: undefined }
    : { scope };

/** What the form says under Result. */
export function targetNote(skill: Pick<Skill, 'scope' | 'target'>) {
  if (skill.scope === 'general') {
    return 'A general skill answers in its conversation; it reads Relay’s data instead of one issue.';
  }
  if (skill.target.kind === 'changeSet') {
    return 'Changes to review in their own dialog: the answer is JSON operations, and nothing reaches Jira until you apply them.';
  }
  return skill.target.kind === 'note'
    ? undefined
    : 'A draft to review: nothing reaches Jira until you post or save it.';
}

/** Whether a site field is the one this target writes to. */
export const targetsField = (target: SkillTarget, field: RichTextField) =>
  (target.kind === 'field' && target.fieldId === field.id) ||
  (target.kind === 'namedField' &&
    fieldNamed([field], target.fieldName) !== null);
