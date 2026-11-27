import { useMemo, useState } from 'react';
import {
  matchesSkillsFilter,
  type SkillsFilter,
} from '../../shared/skill-edit';
import { blankSkill, newSkillId, type Skill } from '../../shared/skills';
import { useMutation } from '../data/useMutation';
import { useSkills } from '../data/useSkills';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useEntityListPage } from './useEntityListPage';
import { useImportChecklist } from './useImportChecklist';
import { useListFilter } from './useListFilter';

const idOf = (skill: Skill) => skill.id;

/**
 * The Skills page's state and handlers, on the list pages' hook
 * (`useEntityListPage`) as the Rules page's: the filtered list, the skill
 * commands (⌘N, ⌘D, ⌘⌫), import, export, Restore defaults and Start clean,
 * drag to reorder. Deleting is an undo step; Start clean still asks, since
 * it takes every default at once.
 */
export function useSkillsPage() {
  const entry = useCommandEntry();
  const skills = useSkills();
  const [filter, setFilter] = useListFilter<SkillsFilter>('skills');
  const add = useMutation('skillCreate');
  const reorder = useMutation('skillReorder');
  const duplicate = useMutation('skillDuplicate');
  const remove = useMutation('skillDelete');
  const importSkills = useMutation('skillsImport');
  const restoreDefaults = useMutation('skillRestoreDefaults');
  const startClean = useMutation('skillStartClean');

  const [confirmStart, setConfirmStart] = useState(false);
  const skillsMenu = useMenuButton();

  const all = useMemo(() => skills.data ?? [], [skills.data]);
  const shown = useMemo(
    () => all.filter((skill) => matchesSkillsFilter(skill, filter)),
    [all, filter],
  );

  const page = useEntityListPage<Skill>({
    page: 'skills',
    all,
    shown,
    idOf,
    status: skills.status,
    palette: (current) => ({
      kinds: ['skill'],
      count: 1,
      title: current.name,
      issueKeys: [],
    }),
    header: (skill) => skill.name,
    menu: () => [
      entry('automation.duplicate', { kind: 'skill' }, { label: 'Duplicate' }),
      entry(
        'automation.exportSelected',
        { kind: 'skill' },
        { label: 'Export…' },
      ),
    ],
    remove: {
      command: 'automation.delete',
      kind: 'skill',
      run: (targets) => void remove.run({ ids: targets.map(idOf) }),
    },
  });
  const { current, markNew, select } = page;

  // ── Commands ─────────────────────────────────────────────────────────
  const create = (skill: Skill) => {
    void add.run({ skill });
    if (!matchesSkillsFilter(skill, filter)) setFilter('all');
    markNew(skill.id);
    select(skill.id, true);
  };

  const duplicateSkill = (skill: Skill | null) => {
    if (!skill) return;
    const newId = newSkillId();
    void duplicate.run({ id: skill.id, newId });
    markNew(newId);
    select(newId);
  };

  const importing = useImportChecklist(
    () => runCommand('skills.readImport', undefined),
    (e) => e.skill.id,
  );

  const applyImport = () => {
    if (!importing.state) return;
    const { preview, chosen } = importing.state;
    const ids = preview.entries
      .filter((e) => e.state !== 'unchanged' && chosen.has(e.skill.id))
      .map((e) => e.skill.id);
    void importSkills.run({
      skills: preview.entries.map((e) => e.skill),
      ids,
    });
    importing.close();
  };

  useCommandHandler(
    'automation.new',
    () => create(blankSkill()),
    true,
    false,
    'skill',
  );
  useCommandHandler(
    'automation.import',
    () => void importing.start(),
    true,
    false,
    'skill',
  );
  useCommandHandler(
    'automation.duplicate',
    () => duplicateSkill(current),
    !!current,
    false,
    'skill',
  );
  useCommandHandler(
    'automation.exportSelected',
    () => {
      if (current) void runCommand('skills.export', { ids: [current.id] });
    },
    !!current,
    false,
    'skill',
  );
  useCommandHandler('skills.restoreDefaults', () => {
    void restoreDefaults.run({});
  });
  useCommandHandler('skills.startClean', () => setConfirmStart(true));

  // The header's Skills menu: what acts on all of them.
  const openSkillsMenu = () =>
    void skillsMenu.show([
      entry('automation.import', { kind: 'skill' }),
      {
        label: 'Export',
        submenu: () => [
          entry('skills.export', undefined, { label: 'All skills…' }),
          {
            ...entry(
              'automation.exportSelected',
              { kind: 'skill' },
              {
                label: 'This skill…',
              },
            ),
            enabled: !!current,
          },
        ],
        run: () => {},
      },
      { separator: true },
      entry('skills.restoreDefaults'),
      entry('skills.startClean', undefined, { label: 'Start clean…' }),
    ]);

  // The full order goes to main.
  const reorderable = useDragReorder(
    all.map(idOf),
    (ids) => void reorder.run({ ids }),
  );

  return {
    ...page,
    skills,
    all,
    shown,
    filter,
    setFilter,
    skillsMenu,
    openSkillsMenu,
    rowProps: reorderable.rowProps,
    importing,
    applyImport,
    confirmStart,
    confirmStartClean: () => {
      setConfirmStart(false);
      void startClean.run({});
    },
    cancelConfirm: () => setConfirmStart(false),
  };
}

export type SkillsPage = ReturnType<typeof useSkillsPage>;
