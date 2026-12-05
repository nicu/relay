// What the Skills page does to a skill, without the page: its filter, the
// edits its form makes, and the sentences it says about one.

import type { RichTextField } from './rich-fields';
import {
  READ_LABELS,
  fieldNamed,
  type Skill,
  type SkillRead,
  type SkillScope,
  type SkillTarget,
} from './skills';

export type SkillsFilter = 'all' | 'issue' | 'general';

export const matchesSkillsFilter = (skill: Skill, filter: SkillsFilter) =>
  filter === 'all' || skill.scope === filter;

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

/** What a row says it reads. */
export const readsText = (reads: readonly SkillRead[]) =>
  reads.map((read) => READ_LABELS[read]).join(', ') || 'Its instructions only';
