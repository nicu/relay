import { describe, expect, it, vi } from 'vitest';
import type { SkillTarget } from '../../../shared/skills';
import { MockSkill } from '../../../test/mocks/src/shared/skills.mock';
import { MockRichTextField } from '../../../test/mocks/src/shared/rich-fields.mock';
import { MockRule } from '../../../test/mocks/src/shared/rules/model.mock';
import {
  skillImportRows,
  skillReadViews,
  skillRowView,
  skillTargetEntries,
} from '../skillsPage';
import { groupMatchLabel, whenDays } from '../ruleForm';
import { ruleImportRows, ruleRowView } from '../rulesPage';

describe('whenDays', () => {
  it('draws the week from Sunday, the rule’s days selected', () => {
    const days = whenDays([1]);
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ letter: 'S', selected: false });
    expect(days[1]).toMatchObject({ letter: 'M', selected: true });
  });
});

describe('groupMatchLabel', () => {
  it('names a group by its match', () => {
    expect(groupMatchLabel('any')).toBe('Any of');
    expect(groupMatchLabel('all')).toBe('All of');
  });
});

describe('ruleRowView', () => {
  it('names the switch with its state', () => {
    const rule = MockRule({
      name: 'Mute',
      enabled: false,
      when: { kind: 'change' },
      event: { match: 'all', conditions: [] },
      if: { match: 'all', conditions: [] },
      then: [{ do: 'hide' }],
    });
    expect(ruleRowView(rule).switchLabel).toBe('Mute: off');
  });
});

describe('import rows', () => {
  it('ticks what’s chosen and flags statuses this site lacks', () => {
    const rule = MockRule({ id: 'r', name: 'Mute' });
    const rows = ruleImportRows(
      {
        fileName: 'rules.json',
        entries: [{ rule, state: 'new', unknownStatuses: ['QA'] }],
      },
      new Set(['r']),
    );
    expect(rows[0]).toMatchObject({ id: 'r', checked: true });
    expect(rows[0].detail).toContain('QA');
  });

  it('lists skills the same way', () => {
    const skill = MockSkill({ id: 'r' });
    const rows = skillImportRows(
      { fileName: 'skills.json', entries: [{ skill, state: 'unchanged' }] },
      new Set(),
    );
    expect(rows[0]).toMatchObject({ id: 'r', checked: false });
  });
});

describe('skillRowView', () => {
  it('says where the result goes and what it reads', () => {
    const view = skillRowView(
      MockSkill({ reads: [], target: { kind: 'note' }, scope: 'general' }),
    );
    expect(view.reads).toBe('Its instructions only');
    expect(view.target.startsWith('→ ')).toBe(true);
    expect(view.builtIn).toBe(false);
  });
});

describe('skillReadViews', () => {
  it('lists every read, those it has checked', () => {
    const reads = skillReadViews(['code']);
    expect(reads.length).toBeGreaterThan(1);
    expect(reads.filter((r) => r.checked).map((r) => r.value)).toEqual([
      'code',
    ]);
  });
});

describe('skillTargetEntries', () => {
  const fields = [MockRichTextField({ id: 'customfield_1', name: 'Notes' })];
  const issueSkill = {
    scope: 'issue' as const,
    target: { kind: 'comment' } as SkillTarget,
  };

  it('gives a general skill only its note', () => {
    const entries = skillTargetEntries(
      { scope: 'general', target: { kind: 'note' } },
      fields,
      vi.fn(),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ checked: true });
  });

  it('offers a site’s fields under Field, and none without them', () => {
    const entries = skillTargetEntries(issueSkill, fields, vi.fn());
    expect(entries[0]).toMatchObject({ checked: true });
    expect(entries[2]).toMatchObject({ label: 'Field', enabled: true });
    expect(skillTargetEntries(issueSkill, [], vi.fn())[2]).toMatchObject({
      enabled: false,
    });
  });

  it('picks a field by its id and name', async () => {
    const onPick = vi.fn();
    const entries = skillTargetEntries(issueSkill, fields, onPick);
    const field = entries[2];
    if (!('submenu' in field) || !field.submenu) throw new Error('no submenu');
    const [row] = await field.submenu();
    if (!('run' in row)) throw new Error('no row');
    void row.run();
    expect(onPick).toHaveBeenCalledWith({
      kind: 'field',
      fieldId: 'customfield_1',
      fieldName: 'Notes',
    });
  });
});
