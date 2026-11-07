import {
  blankSkill,
  quickActionRows,
  type QuickActionPref,
} from '../../shared/skills';
import type { Preferences } from '../../shared/settings';
import { useMutation } from '../data/useMutation';
import { useSkills } from '../data/useSkills';
import { runCommand } from '../hooks/useCommands';
import { useDragReorder } from '../hooks/useDragReorder';
import { SettingsQuickActionsPresenter } from '../presenters/SettingsQuickActionsPresenter';

const NEEDS_CODE = 'needs code';

/**
 * Settings › Assistant › Quick actions: the issue skills as a checklist
 * (the shipped defaults ticked until the user changes it), ticked and dragged into `quickActions` through
 * `settings.set`. "+ Custom prompt…" makes a skill, ticks it and opens it
 * in the Skills editor.
 */
export function SettingsQuickActionsContainer({
  rowId,
  prefs,
  onClose,
}: {
  rowId: string;
  prefs: Preferences;
  onClose: () => void;
}) {
  const skills = useSkills().data ?? [];
  const create = useMutation('skillCreate');

  const rows = quickActionRows(prefs.quickActions, skills);
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const save = (value: QuickActionPref[]) =>
    void runCommand('settings.set', { key: 'quickActions', value });

  const reorderable = useDragReorder(
    rows.map((row) => row.skillId),
    (ids) =>
      save(ids.flatMap((id) => rows.filter((row) => row.skillId === id))),
  );
  const { rowProps, drop } = reorderable;

  const addCustom = async () => {
    const skill = { ...blankSkill(), name: 'Custom prompt' };
    await create.run({ skill });
    save([...rows, { skillId: skill.id, enabled: true }]);
    void runCommand('skills.edit', { id: skill.id });
    onClose();
  };

  return (
    <SettingsQuickActionsPresenter
      rowId={rowId}
      actions={rows.map((row) => {
        const skill = byId.get(row.skillId);
        return {
          id: row.skillId,
          label: skill?.name ?? row.skillId,
          note: skill?.needsCode ? NEEDS_CODE : undefined,
          checked: row.enabled,
        };
      })}
      dragging={reorderable.dragging}
      drop={drop && { id: drop.id, side: drop.at }}
      onToggle={(id, enabled) =>
        save(
          rows.map((row) => (row.skillId === id ? { ...row, enabled } : row)),
        )
      }
      onDragStart={(id, event) => rowProps(id).onDragStart(event)}
      onDragOver={(id, event) => rowProps(id).onDragOver(event)}
      onDragLeave={(id) => rowProps(id).onDragLeave()}
      onDrop={(id, event) => rowProps(id).onDrop(event)}
      onDragEnd={reorderable.onDragEnd}
      onMove={(id, by) => {
        const from = rows.findIndex((row) => row.skillId === id);
        const to = from + by;
        if (from < 0 || to < 0 || to >= rows.length) return;
        const next = [...rows];
        [next[from], next[to]] = [next[to], next[from]];
        save(next);
      }}
      addLabel="Custom prompt…"
      onAdd={() => void addCustom()}
    />
  );
}
