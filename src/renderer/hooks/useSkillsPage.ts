import { useMemo, useState, type KeyboardEvent } from 'react';
import { nextAfter } from '../../shared/list-page';
import {
  matchesSkillsFilter,
  type SkillsFilter,
} from '../../shared/skill-edit';
import { blankSkill, newSkillId, type Skill } from '../../shared/skills';
import { useMutation } from '../data/useMutation';
import { useSkills } from '../data/useSkills';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useImportChecklist } from './useImportChecklist';
import { useListPageCursor } from './useListPageCursor';
import { usePaletteContext } from './usePaletteContext';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';
import { selectSkill, useSkillsCursor } from './useSkillsCursor';

type Confirm = { kind: 'delete'; skill: Skill } | { kind: 'startClean' };

/**
 * The Skills page's state and handlers, like `useRulesPage`: the filtered
 * list, the skill commands (⌘N, ⌘D, ⌘⌫), import, export, Restore defaults
 * and Start clean, drag to reorder.
 */
export function useSkillsPage() {
  const { acceleratorFor } = usePlatform();
  const entry = useCommandEntry();
  const skills = useSkills();
  const cursor = useSkillsCursor();
  const [filter, setFilter] = usePersistentState<SkillsFilter>(
    'relay.skills.filter',
    'all',
  );
  const openMenu = useContextMenu();
  const add = useMutation('skillCreate');
  const reorder = useMutation('skillReorder');
  const duplicate = useMutation('skillDuplicate');
  const remove = useMutation('skillDelete');
  const importSkills = useMutation('skillsImport');
  const restoreDefaults = useMutation('skillRestoreDefaults');
  const startClean = useMutation('skillStartClean');

  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const skillsMenu = useMenuButton();

  const all = useMemo(() => skills.data ?? [], [skills.data]);
  const shown = useMemo(
    () => all.filter((skill) => matchesSkillsFilter(skill, filter)),
    [all, filter],
  );
  const current = all.find((skill) => skill.id === cursor.current);

  const { listRef, markNew } = useListPageCursor({
    all,
    shown,
    idOf: (skill: Skill) => skill.id,
    rowIndex: (id) => shown.findIndex((r) => r.id === id),
    current: cursor.current,
    status: skills.status,
    select: selectSkill,
  });

  usePaletteContext(
    current
      ? { kinds: ['skill'], count: 1, title: current.name, issueKeys: [] }
      : null,
  );

  // ── Commands ─────────────────────────────────────────────────────────
  const create = (skill: Skill) => {
    void add.run({ skill });
    if (!matchesSkillsFilter(skill, filter)) setFilter('all');
    markNew(skill.id);
    selectSkill(skill.id, true);
  };

  const duplicateSkill = (skill: Skill | undefined) => {
    if (!skill) return;
    const newId = newSkillId();
    void duplicate.run({ id: skill.id, newId });
    markNew(newId);
    selectSkill(newId);
  };

  const askDelete = (skill: Skill | undefined) => {
    if (skill) setConfirm({ kind: 'delete', skill });
  };

  const deleteNow = (skill: Skill) => {
    setConfirm(null);
    const next = nextAfter(shown, (r) => r.id, skill.id);
    void remove.run({ ids: [skill.id] });
    selectSkill(next ? next.id : null);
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

  useCommandHandler('skills.new', () => create(blankSkill()));
  useCommandHandler('skills.import', () => void importing.start());
  useCommandHandler('skills.duplicate', () => duplicateSkill(current));
  useCommandHandler('skills.delete', () => askDelete(current));
  useCommandHandler('skills.exportSelected', () => {
    if (current) void runCommand('skills.export', { ids: [current.id] });
  });
  useCommandHandler('skills.restoreDefaults', () => {
    void restoreDefaults.run({});
  });
  useCommandHandler('skills.startClean', () =>
    setConfirm({ kind: 'startClean' }),
  );

  // The header's Skills menu: what acts on all of them.
  const openSkillsMenu = () =>
    void skillsMenu.show([
      entry('skills.import'),
      {
        label: 'Export',
        submenu: () => [
          entry('skills.export', 'All Skills…'),
          {
            ...entry('skills.exportSelected', 'This Skill…'),
            enabled: !!current,
          },
        ],
        run: () => {},
      },
      { separator: true },
      entry('skills.restoreDefaults'),
      entry('skills.startClean', 'Start Clean…'),
    ]);

  const rowMenu = (skill: Skill, at?: { x: number; y: number }) => {
    selectSkill(skill.id);
    void openMenu(
      [
        { header: skill.name },
        {
          label: 'Duplicate',
          accelerator: acceleratorFor('skills.duplicate'),
          run: () => duplicateSkill(skill),
        },
        {
          label: 'Export…',
          run: () => void runCommand('skills.export', { ids: [skill.id] }),
        },
        { separator: true },
        {
          label: 'Delete',
          accelerator: acceleratorFor('skills.delete'),
          run: () => askDelete(skill),
        },
      ],
      at,
    );
  };

  /** ↵ on the row under the cursor; true when it took the key. */
  const rowKey = (event: KeyboardEvent, focusedIndex: number) => {
    const skill = shown[focusedIndex];
    if (!skill || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === 'Enter') {
      event.preventDefault();
      selectSkill(skill.id, true);
      return true;
    }
    return false;
  };

  // The full order goes to main.
  const reorderable = useDragReorder(
    all.map((skill) => skill.id),
    (ids) => void reorder.run({ ids }),
  );

  return {
    skills,
    all,
    shown,
    filter,
    setFilter,
    openId: cursor.current,
    listRef,
    skillsMenu,
    openSkillsMenu,
    rowMenu,
    rowKey,
    rowProps: reorderable.rowProps,
    importing,
    applyImport,
    confirm,
    deleteNow,
    confirmStartClean: () => {
      setConfirm(null);
      void startClean.run({});
    },
    cancelConfirm: () => setConfirm(null),
  };
}

export type SkillsPage = ReturnType<typeof useSkillsPage>;
