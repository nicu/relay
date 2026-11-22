import { describe, expect, it } from 'vitest';
import {
  SETTINGS,
  DEFAULT_PREFERENCES,
  movedCommandId,
  normalizePreferences,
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

describe('settings saved while skills were recipes', () => {
  it('keeps their shortcuts, quick actions and disabled MCP tools', () => {
    const prefs = normalizePreferences({
      shortcuts: { 'recipes.new': 'Mod+Shift+N', 'nav.flow': 'Mod+9' },
      quickActions: [{ recipeId: 'summary', enabled: true }],
      mcpDisabledTools: ['recipes_delete'],
    });
    expect(prefs.shortcuts).toEqual({
      'skills.new': 'Mod+Shift+N',
      'nav.rules': 'Mod+9',
    });
    expect(prefs.quickActions).toEqual([{ skillId: 'summary', enabled: true }]);
    expect(prefs.mcpDisabledTools).toEqual(['skills_delete']);
  });

  it('moves a command id to its new name', () => {
    expect(movedCommandId('assistant.runRecipe')).toBe('assistant.runSkill');
    expect(movedCommandId('issue.copyKey')).toBe('issue.copyKey');
  });
});

describe('tabs kept ready', () => {
  it('stays between 1 and 10, 1 by default', () => {
    expect(normalizePreferences({}).tabsKeptAlive).toBe(1);
    expect(normalizePreferences({ tabsKeptAlive: 40 }).tabsKeptAlive).toBe(10);
    expect(normalizePreferences({ tabsKeptAlive: 0 }).tabsKeptAlive).toBe(1);
    expect(normalizePreferences({ tabsKeptAlive: 'x' }).tabsKeptAlive).toBe(1);
  });
});

describe('settings saved at font size 13', () => {
  it('reads it as 12, the default, and keeps 14', () => {
    expect(normalizePreferences({ fontSize: 13 }).fontSize).toBe(12);
    expect(normalizePreferences({ fontSize: 14 }).fontSize).toBe(14);
  });
});

describe('Sync every', () => {
  it('is five minutes at least: a saved 1 reads as 5', () => {
    for (const given of [1, 2, 0])
      expect(
        normalizePreferences({ syncEveryMinutes: given }).syncEveryMinutes,
      ).toBe(5);
    expect(
      normalizePreferences({ syncEveryMinutes: 15 }).syncEveryMinutes,
    ).toBe(15);
  });

  it('offers nothing shorter', () => {
    const row = SETTINGS.flatMap((section) => section.groups)
      .flatMap((group) => group.rows)
      .find((one) => one.id === 'jira.syncEvery');
    expect(row?.control).toMatchObject({
      options: [5, 15, 30, 60].map((value) => ({ value })),
    });
  });
});
