// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKILLS,
  RETIRED_SKILLS,
  type Skill,
} from '../../../shared/skills';
import { testDatabase } from '../../../test/db';
import { createSkillsRepository } from '../skills';

const [STANDUP] = RETIRED_SKILLS;

/** A database holding these skills, as an earlier version left it. */
function stored(skills: Skill[]) {
  const db = testDatabase();
  const insert = db.prepare(
    'INSERT INTO skills (id, position, built_in, body, updated_at) VALUES (?, ?, ?, ?, ?)',
  );
  skills.forEach((skill, index) =>
    insert.run(
      skill.id,
      index,
      skill.builtIn ?? null,
      // Stored with the time it was seeded or saved, as the app does.
      JSON.stringify({ ...skill, updatedAt: 5 }),
      5,
    ),
  );
  const repo = createSkillsRepository(db);
  repo.seed();
  return repo;
}

describe('a retired default skill', () => {
  it('goes when it is as it shipped', () => {
    const skills = stored([STANDUP]).list();
    expect(skills.map((s) => s.id)).not.toContain(STANDUP.id);
  });

  it('stays as the user’s own once they changed it', () => {
    const edited = { ...STANDUP, prompt: 'My own standup, in bullets.' };
    const skills = stored([edited]).list();
    const kept = skills.find((s) => s.id === STANDUP.id);
    expect(kept).toMatchObject({ prompt: 'My own standup, in bullets.' });
    expect(kept?.builtIn).toBeUndefined();
  });

  it('is never seeded again', () => {
    const skills = stored([]).list();
    expect(skills.length).toBeGreaterThan(0);
    expect(skills.map((s) => s.id)).not.toContain(STANDUP.id);
  });
});

describe('seeding the defaults', () => {
  it('is a write of its own: reading never seeds', () => {
    const repo = createSkillsRepository(testDatabase());
    expect(repo.list()).toEqual([]);
    expect(repo.state()).toEqual({ skills: [], removed: [] });
    expect(repo.seed()).toBe(true);
    expect(repo.list().map((s) => s.id)).toEqual(
      DEFAULT_SKILLS.map((s) => s.id),
    );
    // Nothing more to add: nothing to announce.
    expect(repo.seed()).toBe(false);
  });

  it('leaves a removed default out', () => {
    const repo = createSkillsRepository(testDatabase());
    const [first] = DEFAULT_SKILLS;
    repo.replace({ skills: [], removed: [first.builtIn!] });
    repo.seed();
    expect(repo.list().map((s) => s.id)).not.toContain(first.id);
  });
});
