// Skill mutations, by registry name: local only (no outbox), undoable by
// restoring the whole stored state (the list and the removed defaults), like
// rule-mutations.ts. docs/skills.md.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import {
  DEFAULT_SKILLS,
  normalizeSkill,
  skillContent,
  type Skill,
} from '../../shared/skills';
import type { Database } from '../db/database';
import { type SkillsState } from '../db/skills';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';
import { isEqual } from '../../shared/equal';
import { plural } from '../../shared/format';
import { repositoriesOf } from '../db/repositories';

type SkillMutationName = Extract<
  MutationName,
  `skill${string}` | 'skillsImport'
>;

export type SkillMutations = {
  [M in SkillMutationName]: MutationImpl<MutationParams<M>>;
};

/** The defaults' `builtIn` names. */
const BUILT_INS = DEFAULT_SKILLS.flatMap((r) => (r.builtIn ? [r.builtIn] : []));

export function createSkillMutations(deps: { db: Database }): SkillMutations {
  const repo = repositoriesOf(deps.db).skills;

  const plan = (
    label: string,
    done: string,
    next: () => SkillsState | null,
    /** The skill to open after an undo (one that's back or still there). */
    select?: string,
  ): UndoPlan | null => {
    const target = next();
    if (!target) return null;
    return {
      label,
      done,
      afterUndo: select
        ? { id: 'automation.edit', params: { kind: 'skill', id: select } }
        : undefined,
      capture: () => {
        const before = repo.state();
        return () => repo.replace(before);
      },
      apply: () => repo.replace(target),
    };
  };

  const run = (target: SkillsState | null) => {
    if (target) repo.replace(target);
  };

  const named = (ids: string[]) => {
    if (ids.length !== 1) return `${ids.length} skills`;
    const skill = repo.list().find((r) => r.id === ids[0]);
    return skill ? `“${skill.name}”` : '1 skill';
  };

  /** Untrusted input as a skill, stamped now; null when it isn't one. */
  const clean = (value: unknown): Skill | null => {
    const skill = normalizeSkill(value);
    return skill && { ...skill, updatedAt: Date.now() };
  };

  const created = ({ skill }: MutationParams<'skillCreate'>) => {
    const next = clean(skill);
    const state = repo.state();
    if (!next || state.skills.some((r) => r.id === next.id)) return null;
    // A new skill is the user's own, whatever it says.
    const { builtIn: _builtIn, ...own } = next;
    return { ...state, skills: [...state.skills, own] };
  };

  // Update only: a save of a skill deleted meanwhile must not bring it back.
  // Which default a skill is stays as stored.
  const saved = ({ skill }: MutationParams<'skillSave'>) => {
    const next = clean(skill);
    const state = repo.state();
    const index = state.skills.findIndex((r) => r.id === next?.id);
    if (!next || index < 0) return null;
    const { builtIn: _builtIn, ...rest } = next;
    const builtIn = state.skills[index].builtIn;
    const skills = [...state.skills];
    skills[index] = { ...rest, ...(builtIn ? { builtIn } : {}) };
    return { ...state, skills };
  };

  /** Deleting a default remembers it, so it isn't seeded again. */
  const deleted = (ids: string[]) => {
    const state = repo.state();
    const gone = state.skills.filter((r) => ids.includes(r.id));
    if (gone.length === 0) return null;
    return {
      skills: state.skills.filter((r) => !ids.includes(r.id)),
      removed: [
        ...state.removed,
        ...gone.flatMap((r) => (r.builtIn ? [r.builtIn] : [])),
      ],
    };
  };

  const duplicated = (id: string, newId: string) => {
    const state = repo.state();
    const index = state.skills.findIndex((r) => r.id === id);
    if (index < 0 || state.skills.some((r) => r.id === newId)) return null;
    const { builtIn: _builtIn, ...rest } = state.skills[index];
    const copy: Skill = {
      ...rest,
      id: newId,
      name: `${rest.name} (copy)`,
      updatedAt: Date.now(),
    };
    const skills = [...state.skills];
    skills.splice(index + 1, 0, copy);
    return { ...state, skills };
  };

  const reordered = (ids: string[]) => {
    const state = repo.state();
    const byId = new Map(state.skills.map((r) => [r.id, r]));
    const ordered = [...new Set(ids)]
      .map((id) => byId.get(id))
      .filter((r): r is Skill => !!r);
    // Anything the caller didn't mention keeps its place at the end.
    const rest = state.skills.filter((r) => !ids.includes(r.id));
    const skills = [...ordered, ...rest];
    return skills.some((r, i) => r.id !== state.skills[i]?.id)
      ? { ...state, skills }
      : null;
  };

  /** Every default as shipped: changed ones reset in place, missing ones at the end. */
  const restored = () => {
    const state = repo.state();
    const now = Date.now();
    const shipped = new Map(DEFAULT_SKILLS.map((r) => [r.builtIn, r]));
    const skills = state.skills.map((skill) => {
      const original = skill.builtIn && shipped.get(skill.builtIn);
      return original && skillContent(original) !== skillContent(skill)
        ? { ...original, updatedAt: now }
        : skill;
    });
    for (const original of DEFAULT_SKILLS) {
      if (
        !skills.some(
          (r) => r.builtIn === original.builtIn || r.id === original.id,
        )
      ) {
        skills.push({ ...original, updatedAt: now });
      }
    }
    const next = { skills, removed: [] };
    return isEqual(next, state) ? null : next;
  };

  // Every default goes, the user's own stay; none is seeded again.
  const cleared = () => {
    const state = repo.state();
    const skills = state.skills.filter((r) => !r.builtIn);
    const removed = [...new Set([...state.removed, ...BUILT_INS])];
    if (
      skills.length === state.skills.length &&
      removed.length === state.removed.length
    ) {
      return null;
    }
    return { skills, removed };
  };

  const imported = ({
    skills: incoming,
    ids,
  }: MutationParams<'skillsImport'>) => {
    const chosen = incoming
      .map(clean)
      .filter((r): r is Skill => !!r && (!ids || ids.includes(r.id)));
    if (chosen.length === 0) return null;
    const state = repo.state();
    const skills = [...state.skills];
    for (const { builtIn: _builtIn, ...skill } of chosen) {
      const index = skills.findIndex((r) => r.id === skill.id);
      // A replaced default stays that default; anything else is the user's.
      if (index >= 0) {
        const builtIn = skills[index].builtIn;
        skills[index] = { ...skill, ...(builtIn ? { builtIn } : {}) };
      } else {
        skills.push(skill);
      }
    }
    return { ...state, skills };
  };

  return {
    skillCreate: {
      run: (params) => run(created(params)),
      undoable: (params) =>
        plan(`Add “${params.skill.name}”`, `Added “${params.skill.name}”`, () =>
          created(params),
        ),
    },
    skillSave: {
      run: (params) => run(saved(params)),
      undoable: (params) =>
        plan(
          `Save “${params.skill.name}”`,
          `Saved “${params.skill.name}”`,
          () => saved(params),
          params.skill.id,
        ),
    },
    skillDelete: {
      run: ({ ids }) => run(deleted(ids)),
      undoable: ({ ids }) =>
        plan(
          `Delete ${named(ids)}`,
          `Deleted ${named(ids)}`,
          () => deleted(ids),
          ids[0],
        ),
    },
    skillDuplicate: {
      run: ({ id, newId }) => run(duplicated(id, newId)),
      undoable: ({ id, newId }) =>
        plan(
          `Duplicate ${named([id])}`,
          `Duplicated ${named([id])}`,
          () => duplicated(id, newId),
          id,
        ),
    },
    skillReorder: {
      run: ({ ids }) => run(reordered(ids)),
      undoable: ({ ids }) =>
        plan('Reorder skills', 'Reordered skills', () => reordered(ids)),
    },
    skillRestoreDefaults: {
      run: () => run(restored()),
      undoable: () =>
        plan('Restore default skills', 'Restored default skills', restored),
    },
    skillStartClean: {
      run: () => run(cleared()),
      undoable: () =>
        plan('Remove default skills', 'Removed default skills', cleared),
    },
    skillsImport: {
      run: (params) => run(imported(params)),
      undoable: (params) => {
        const what = plural(
          params.ids?.length ?? params.skills.length,
          'skill',
        );
        return plan(`Import ${what}`, `Imported ${what}`, () =>
          imported(params),
        );
      },
    },
  };
}
