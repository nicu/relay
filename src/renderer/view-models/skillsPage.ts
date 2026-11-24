// The Skills page's rows and its form's choices: the filter switch, a
// skill's row, an import's checklist, the Icon, Runs on and Reads options,
// and the Result menu.

import type { RichTextField } from '../../shared/rich-fields';
import {
  readsText,
  targetsField,
  type SkillsFilter,
} from '../../shared/skill-edit';
import {
  READ_LABELS,
  SKILL_ICONS,
  SKILL_READS,
  SCOPE_LABELS,
  targetLabel,
  type Skill,
  type SkillRead,
  type SkillScope,
  type SkillTarget,
  type SkillsImportPreview,
} from '../../shared/skills';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { IconName, SegmentedOption } from '../primitives';
import { skillIcon } from './conversationEntries';

export const SKILL_FILTERS: SegmentedOption<SkillsFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'issue', label: 'Issue' },
  { value: 'general', label: 'General' },
];

export const SKILL_ICON_OPTIONS: SegmentedOption<IconName>[] = SKILL_ICONS.map(
  (name) => ({ value: name, icon: name, label: name }),
);

export const SKILL_SCOPE_OPTIONS: SegmentedOption<SkillScope>[] = (
  ['issue', 'general'] as const
).map((value) => ({ value, label: SCOPE_LABELS[value] }));

/** A skill's row, as `SkillRowPresenter` draws it. */
export const skillRowView = (skill: Skill) => ({
  name: skill.name,
  icon: skillIcon(skill.icon),
  reads: readsText(skill.reads),
  target: `→ ${targetLabel(skill.target)}`,
  scope: SCOPE_LABELS[skill.scope],
  builtIn: !!skill.builtIn,
});

export const skillImportRows = (
  preview: SkillsImportPreview,
  chosen: ReadonlySet<string>,
): ImportChecklistRowView[] =>
  preview.entries.map((entry) => ({
    id: entry.skill.id,
    name: entry.skill.name,
    state: entry.state,
    checked: chosen.has(entry.skill.id),
  }));

/** Every read as a checkbox, those the skill has checked. */
export const skillReadViews = (
  reads: readonly SkillRead[],
): SkillReadView<SkillRead>[] =>
  SKILL_READS.map((read) => ({
    value: read,
    label: READ_LABELS[read],
    checked: reads.includes(read),
  }));

/**
 * Result: where the answer goes. A general skill only has its note; one on
 * an issue a comment, the description, a site's field, changes to review
 * (a change set), or a note.
 */
export function skillTargetEntries(
  skill: Pick<Skill, 'scope' | 'target'>,
  fields: readonly RichTextField[],
  onPick: (target: SkillTarget) => void,
): MenuEntry[] {
  const pick = (
    label: string,
    target: SkillTarget,
    checked: boolean,
  ): MenuEntry => ({ label, checked, run: () => onPick(target) });
  const plain = (
    kind: 'comment' | 'description' | 'note' | 'changeSet',
    checked: boolean,
  ) => pick(targetLabel({ kind }), { kind }, checked);
  const now = skill.target;
  if (skill.scope === 'general') return [plain('note', true)];
  return [
    plain('comment', now.kind === 'comment'),
    plain('description', now.kind === 'description'),
    {
      label: 'Field',
      enabled: fields.length > 0,
      submenu: () =>
        fields.map((field) =>
          pick(
            field.name,
            { kind: 'field', fieldId: field.id, fieldName: field.name },
            targetsField(now, field),
          ),
        ),
      run: () => {},
    },
    plain('changeSet', now.kind === 'changeSet'),
    { separator: true },
    plain('note', now.kind === 'note'),
  ];
}

/** An import's checklist as its dialog draws it (`importChecklistView`). */
export interface ImportChecklistView {
  rows: (ImportChecklistRowView & {
    /** Ticked to import: never what's already here. */
    ticked: boolean;
    /** Already here: shown, never picked, and why on hover. */
    disabledTitle?: string;
    /** `new`, `replaces`, `already here`. */
    stateLabel: string;
  })[];
  /** `Import 2 skills`; disabled with none ticked. */
  applyLabel: string;
  canApply: boolean;
  /** `This file has no skills.` */
  emptyText: string;
}

const IMPORT_STATE_LABELS = {
  new: 'new',
  replaces: 'replaces',
  unchanged: 'already here',
} as const;

/** What an import would add or replace, for its checklist; `noun`: `['skill', 'skills']`. */
export function importChecklistView(
  rows: readonly ImportChecklistRowView[],
  [one, many]: readonly [string, string],
): ImportChecklistView {
  const chosen = rows.filter(
    (row) => row.checked && row.state !== 'unchanged',
  ).length;
  return {
    rows: rows.map((row) => ({
      ...row,
      ticked: row.checked && row.state !== 'unchanged',
      disabledTitle:
        row.state === 'unchanged'
          ? `The same ${one} is already here.`
          : undefined,
      stateLabel: IMPORT_STATE_LABELS[row.state],
    })),
    applyLabel: `Import ${chosen} ${chosen === 1 ? one : many}`,
    canApply: chosen > 0,
    emptyText: `This file has no ${many}.`,
  };
}

export interface ImportChecklistRowView {
  id: string;
  name: string;
  /** `unchanged`: already here with the same content, shown but not tickable. */
  state: 'new' | 'replaces' | 'unchanged';
  /** A line under it ("Unknown here: QA. It arrives turned off."). */
  detail?: string;
  checked: boolean;
}

export interface SkillReadView<R extends string> {
  value: R;
  label: string;
  checked: boolean;
}
