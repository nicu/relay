import { describe, expect, it } from 'vitest';
import { DEFAULT_SKILLS, normalizeSkill } from '../skills';
import { TOOLSETS } from '../toolsets';

describe('Reproduce', () => {
  const reproduce = DEFAULT_SKILLS.find((skill) => skill.id === 'reproduce');

  it('ships, starting with the browser’s tools and running beside the chat', () => {
    expect(reproduce).toMatchObject({ beside: true, scope: 'issue' });
    const ids = TOOLSETS.map((set) => set.id);
    expect(reproduce?.toolsets?.every((id) => ids.includes(id))).toBe(true);
    expect(reproduce?.toolsets).toContain('browser');
  });

  it('keeps its toolsets and lane through a stored copy', () => {
    expect(normalizeSkill(reproduce)).toMatchObject({
      toolsets: reproduce?.toolsets,
      beside: true,
    });
    expect(normalizeSkill({ ...reproduce, beside: 'yes' })).not.toHaveProperty(
      'beside',
    );
  });
});
