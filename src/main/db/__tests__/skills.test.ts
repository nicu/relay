// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RETIRED_SKILLS, type Skill } from '../../../shared/skills';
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
  return createSkillsRepository(db);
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
