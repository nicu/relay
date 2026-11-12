// What the Skills page does to a skill, without the page: its filter, the
// edits its form makes, and the sentences it says about one.

import type { RichTextField } from './rich-fields';
import {
  READ_LABELS,
  SKILL_READS,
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

/** The reads with `read` taken out or put in, in their fixed order. */
export const toggledRead = (
  reads: readonly SkillRead[],
  read: SkillRead,
): SkillRead[] =>
  reads.includes(read)
    ? reads.filter((r) => r !== read)
    : SKILL_READS.filter((r) => r === read || reads.includes(r));

/** Needs code: needing it reads it too. */
export const needsCodeEdit = (
  reads: readonly SkillRead[],
  checked: boolean,
): Partial<Skill> =>
  checked
    ? {
        needsCode: true,
        reads: reads.includes('code') ? [...reads] : [...reads, 'code'],
      }
    : { needsCode: undefined };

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

/** What deleting a skill keeps, and how a default comes back. */
export const skillDeleteText = (skill: Pick<Skill, 'name' | 'builtIn'>) =>
  skill.builtIn
    ? `“${skill.name}” leaves the list. Restore defaults brings it back.`
    : `“${skill.name}” leaves the list. Its past conversations stay.`;
