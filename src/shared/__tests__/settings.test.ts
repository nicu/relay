import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  searchGroups,
  searchSettings,
  sectionOfRow,
  sectionShown,
} from '../settings';

const offAssistant = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'off',
} as const;
const onAssistant = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'anthropic',
  model: 'claude',
} as const;

describe('settings sections', () => {
  it('finds a row’s section', () => {
    expect(sectionOfRow('model.model')).toBe('model');
    expect(sectionOfRow('nope')).toBeUndefined();
    expect(sectionOfRow(undefined)).toBeUndefined();
  });

  it('shows Settings › Assistant only once a model is set up', () => {
    expect(sectionShown('assistant', offAssistant)).toBe(false);
    expect(sectionShown('assistant', onAssistant)).toBe(true);
    expect(sectionShown('model', offAssistant)).toBe(true);
  });
});

describe('searchSettings', () => {
  it('finds nothing for an empty query', () => {
    expect(searchSettings('  ')).toEqual([]);
  });

  it('leaves out the hidden sections when told what is set up', () => {
    const sections = (assistant?: typeof offAssistant | typeof onAssistant) =>
      searchSettings('assistant', assistant).map((r) => r.section.id);
    expect(sections(onAssistant)).toContain('assistant');
    expect(sections(offAssistant)).not.toContain('assistant');
  });

  it('groups the hits by each section’s groups', () => {
    const results = searchSettings('theme');
    const groups = searchGroups(results);
    const hits = results.reduce((sum, r) => sum + r.rows.length, 0);
    expect(groups.flatMap((g) => g.rows)).toHaveLength(hits);
    for (const { section, group, rows } of groups) {
      const hit = results.find((r) => r.section === section)!;
      expect(rows).toEqual(
        hit.rows.filter((r) => r.group === group).map((r) => r.row),
      );
    }
  });
});
