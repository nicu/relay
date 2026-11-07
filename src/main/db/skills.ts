// The Assistant's skills in SQLite (0021_skills.sql): the list in order,
// and the defaults the user removed (not seeded again until Restore
// defaults). docs/skills.md.

import {
  DEFAULT_SKILLS,
  normalizeSkill,
  withoutRetired,
  type Skill,
} from '../../shared/skills';
import { transaction, type Database } from './database';

/** The whole stored state: what an undo step snapshots and puts back. */
export interface SkillsState {
  skills: Skill[];
  /** `builtIn` names of defaults deleted or cleared (Start clean). */
  removed: string[];
}

export interface SkillsRepository {
  /** Every skill, in list order; the defaults are seeded on the first read. */
  list(): Skill[];
  state(): SkillsState;
  /** Replaces the list (order included) and the removed defaults in one transaction. */
  replace(state: SkillsState): void;
}

/** Databases whose defaults were seeded by this process. */
const seeded = new WeakSet<Database>();

export function createSkillsRepository(db: Database): SkillsRepository {
  const selectSkills = db.prepare('SELECT body FROM skills ORDER BY position');
  const selectRemoved = db.prepare(
    'SELECT built_in FROM skill_defaults_removed',
  );
  const insertSkill = db.prepare(
    'INSERT INTO skills (id, position, built_in, body, updated_at) VALUES (?, ?, ?, ?, ?)',
  );
  const insertRemoved = db.prepare(
    'INSERT OR IGNORE INTO skill_defaults_removed (built_in) VALUES (?)',
  );

  const read = (): SkillsState => ({
    skills: (selectSkills.all() as { body: string }[])
      .map((row) => normalizeSkill(JSON.parse(row.body)))
      .filter((skill): skill is Skill => skill !== null),
    removed: (selectRemoved.all() as { built_in: string }[]).map(
      (row) => row.built_in,
    ),
  });

  const replace = ({ skills, removed }: SkillsState) => {
    transaction(db, () => {
      db.exec('DELETE FROM skills');
      db.exec('DELETE FROM skill_defaults_removed');
      skills.forEach((skill, index) =>
        insertSkill.run(
          skill.id,
          index,
          skill.builtIn ?? null,
          JSON.stringify(skill),
          skill.updatedAt,
        ),
      );
      for (const name of new Set(removed)) insertRemoved.run(name);
    });
  };

  // Defaults neither here nor removed join the end of the list: on the first
  // open, and when a later version ships a new one. Retired ones go first.
  const seed = () => {
    if (seeded.has(db)) return;
    seeded.add(db);
    const stored = read();
    // Retired defaults: an unchanged copy goes, a changed one is the user's.
    const kept = stored.skills.flatMap((skill) => withoutRetired(skill) ?? []);
    const retiring =
      kept.length !== stored.skills.length ||
      kept.some((skill, i) => skill !== stored.skills[i]);
    const state = { ...stored, skills: kept };
    const missing = DEFAULT_SKILLS.filter(
      (skill) =>
        !state.removed.includes(skill.builtIn ?? '') &&
        !state.skills.some(
          (r) => r.id === skill.id || r.builtIn === skill.builtIn,
        ),
    );
    if (missing.length === 0) {
      if (retiring) replace(state);
      return;
    }
    const now = Date.now();
    replace({
      ...state,
      skills: [
        ...state.skills,
        ...missing.map((skill) => ({ ...skill, updatedAt: now })),
      ],
    });
  };

  return {
    list() {
      seed();
      return read().skills;
    },
    state() {
      seed();
      return read();
    },
    replace(state) {
      seed();
      replace(state);
    },
  };
}
