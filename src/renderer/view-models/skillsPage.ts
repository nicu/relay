// The Skills page's rows and its form's choices: the filter switch, a
// skill's row, an import's checklist, the Icon, Runs on and Reads options,
// and the Result menu.

import type { RichTextField } from '../../shared/rich-fields';
import { plainMarkdown } from '../../shared/markdown';
import { targetsField } from '../../shared/skill-edit';
import {
  SKILL_ICONS,
  SCOPE_LABELS,
  targetLabel,
  type Skill,
  type SkillScope,
  type SkillTarget,
  type SkillsImportPreview,
} from '../../shared/skills';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { IconName, SegmentedOption } from '../primitives';
import { skillIcon } from './conversationEntries';
import { iconLead } from './menuLeads';

/** An icon's name in the Icon menu: `branch` → Branch. */
export const skillIconLabel = (name: string) =>
  name.charAt(0).toUpperCase() + name.slice(1);

/** The Icon menu: every skill icon, the skill's checked. */
export const skillIconEntries = (
  current: IconName,
  onPick: (icon: IconName) => void,
): MenuEntry[] =>
  SKILL_ICONS.map((name) => ({
    label: skillIconLabel(name),
    lead: iconLead(name),
    checked: name === current,
    run: () => onPick(name),
  }));

export const SKILL_SCOPE_OPTIONS: SegmentedOption<SkillScope>[] = (
  ['issue', 'general'] as const
).map((value) => ({ value, label: SCOPE_LABELS[value] }));

/**
 * A skill's row, as `SkillRowPresenter` draws it: what it's asked, and
 * where its answer goes only when that's somewhere (a note is the default).
 */
export const skillRowView = (skill: Skill) => ({
  name: skill.name,
  icon: skillIcon(skill.icon),
  detail: plainMarkdown(skill.prompt) || 'No instructions yet',
  target:
    skill.target.kind === 'note' ? undefined : `→ ${targetLabel(skill.target)}`,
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
