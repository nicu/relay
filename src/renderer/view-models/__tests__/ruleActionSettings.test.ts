import { describe, expect, it, vi } from 'vitest';
import type { Action } from '../../../shared/rules/model';
import { MockSkill } from '../../../test/mocks/src/shared/skills.mock';
import {
  actionScopeOptions,
  actionSettings,
  skillGroups,
  type ActionSettingView,
  playbookGroups,
} from '../ruleActionSettings';

const parts = (action: Action, noSkills = false, onChange = vi.fn()) =>
  actionSettings(action, 'change', noSkills, onChange);

const field = (settings: ActionSettingView[], testId: string) => {
  const found = settings.find((s) => s.part === 'field' && s.testId === testId);
  if (found?.part !== 'field') throw new Error(testId);
  return found;
};

describe('actionSettings', () => {
  it('says a Jira action asks first, last', () => {
    const settings = parts({ do: 'comment', text: '' });
    expect(settings.at(-1)).toMatchObject({
      testId: 'rule-action-settings-asks-first',
    });
    expect(settings.map((s) => s.part)).toContain('placeholders');
  });

  it('drops an empty notification body', () => {
    const onChange = vi.fn();
    const action: Action = { do: 'notify', title: 'T', body: 'B' };
    field(parts(action, false, onChange), 'rule-action-settings-body').onChange(
      '',
    );
    expect(onChange).toHaveBeenCalledWith(
      { do: 'notify', title: 'T', body: undefined },
      true,
    );
  });

  it('ignores hours that aren’t a positive number', () => {
    const onChange = vi.fn();
    const hours = field(
      parts({ do: 'snooze', hours: 24 }, false, onChange),
      'rule-action-settings-hours',
    );
    hours.onChange('0');
    hours.onChange('abc');
    expect(onChange).not.toHaveBeenCalled();
    hours.onChange('2');
    expect(onChange).toHaveBeenCalledWith({ do: 'snooze', hours: 2 }, true);
  });

  it('asks for a version only when it isn’t the next unreleased', () => {
    const next = parts({ do: 'add_to_release', version: 'next_unreleased' });
    expect(next.some((s) => s.part === 'field')).toBe(false);
    const typed = parts({ do: 'add_to_release', version: '1.2' });
    expect(field(typed, 'rule-action-settings-version').value).toBe('1.2');
  });

  it('shows Looks at only for a general skill', () => {
    const action: Action = { do: 'assistant', skillId: 'r', skillName: 'R' };
    expect(parts(action).some((s) => s.part === 'scope')).toBe(false);
    const scoped = parts({ ...action, scope: { kind: 'myWork' } });
    expect(scoped.find((s) => s.part === 'scope')).toMatchObject({
      value: 'myWork',
    });
  });

  it('asks for JQL only on a JQL scope', () => {
    const scoped = parts({
      do: 'assistant',
      skillId: 'r',
      skillName: 'R',
      scope: { kind: 'jql', jql: 'a = 1' },
    });
    expect(field(scoped, 'rule-action-settings-jql').value).toBe('a = 1');
  });

  it('falls back to the first scope offered', () => {
    const scoped = parts({
      do: 'assistant',
      skillId: 'r',
      skillName: 'R',
      scope: { kind: 'epic', key: 'PAY-1' },
    });
    expect(scoped.find((s) => s.part === 'scope')).toMatchObject({
      value: 'issues',
    });
  });

  it('picks a playbook to run, asking first', () => {
    const action: Action = { do: 'playbook', playbookId: '', playbookName: '' };
    const settings = parts(action, true);
    expect(settings.find((s) => s.part === 'picker')).toEqual({
      part: 'picker',
      of: 'playbooks',
      none: true,
    });
    expect(settings.at(-1)).toMatchObject({
      testId: 'rule-action-settings-asks-first',
    });
    expect(
      playbookGroups([{ id: 'p1', name: 'Ship' }], 'p1')[0].options,
    ).toEqual([{ id: 'p1', label: 'Ship', checked: true }]);
  });

  it('passes on that there are no skills', () => {
    const action: Action = { do: 'assistant', skillId: '', skillName: '' };
    expect(parts(action, true).find((s) => s.part === 'picker')).toEqual({
      part: 'picker',
      of: 'skills',
      none: true,
    });
  });
});

describe('actionScopeOptions', () => {
  it('calls issues the matched ones', () => {
    expect(actionScopeOptions('change')[0]).toEqual({
      value: 'issues',
      label: 'Matched issues',
    });
  });
});

describe('skillGroups', () => {
  const skills = [
    MockSkill({ id: 'one', scope: 'issue', target: { kind: 'comment' } }),
    MockSkill({ id: 'all', scope: 'general', target: { kind: 'note' } }),
  ];

  it('offers both on a change rule, the picked one checked', () => {
    const groups = skillGroups(skills, 'all', 'change');
    expect(groups.map((g) => g.heading)).toEqual(['On each issue', 'General']);
    expect(groups[1].options[0].checked).toBe(true);
  });

  it('offers only general ones on a rule with no issue', () => {
    expect(skillGroups(skills, '', 'day').map((g) => g.heading)).toEqual([
      'General',
    ]);
  });
});
