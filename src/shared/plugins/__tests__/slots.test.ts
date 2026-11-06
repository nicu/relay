import { describe, expect, it } from 'vitest';
import {
  checkPluginSetting,
  pluginSettingValues,
  slotResultOf,
  type PluginSettingField,
  type PluginSlotContexts,
} from '../slots';

describe('slotResultOf', () => {
  it('keeps a section to fields and rows, text cut, keys checked', () => {
    expect(
      slotResultOf('issue.rail', {
        fields: [
          { label: 'Open for', value: 12 },
          { label: '', value: 'dropped' },
          'not a field',
        ],
        rows: [
          {
            title: '  Fix   it ',
            issueKey: 'ONE-1',
            tone: 'warn',
            html: '<b>',
          },
          { title: 'No key', issueKey: '../etc', tone: 'neon' },
          { detail: 'no title' },
        ],
        empty: 'Nothing here',
        script: 'alert(1)',
      }),
    ).toEqual({
      fields: [{ label: 'Open for', value: '12' }],
      rows: [
        { title: 'Fix it', issueKey: 'ONE-1', tone: 'warn' },
        { title: 'No key', tone: 'neutral' },
      ],
      empty: 'Nothing here',
    });
    expect(slotResultOf('issue.rail', 'nonsense')).toEqual({
      fields: [],
      rows: [],
    });
  });

  it('draws a Today section the same way (today.section, { date })', () => {
    const context: PluginSlotContexts['today.section'] = { date: '2026-11-06' };
    expect(context.date).toBe('2026-11-06');
    expect(
      slotResultOf('today.section', {
        rows: [{ title: 'Gone stale', issueKey: 'ONE-2' }],
      }),
    ).toEqual({
      fields: [],
      rows: [{ title: 'Gone stale', issueKey: 'ONE-2' }],
    });
  });

  it('keeps badges short, by issue key, with a known tone', () => {
    expect(
      slotResultOf('list.rowBadge', {
        'ONE-1': { text: 'Stale', tone: 'warn' },
        'ONE-2': { text: 'A badge far too long to fit on a row', tone: 'x' },
        'D-3': 'Draft',
        'not a key': { text: 'x' },
        'ONE-4': { text: '' },
      }),
    ).toEqual({
      'ONE-1': { text: 'Stale', tone: 'warn' },
      'ONE-2': { text: 'A badge far too long to ', tone: 'neutral' },
      'D-3': { text: 'Draft', tone: 'neutral' },
    });
    expect(slotResultOf('list.rowBadge', ['ONE-1'])).toEqual({});
  });

  it('copies only text', () => {
    expect(slotResultOf('copy.transform', '- [ONE-1] Fix it')).toBe(
      '- [ONE-1] Fix it',
    );
    expect(slotResultOf('copy.transform', { text: 'x' })).toBe('');
  });
});

const FIELDS: PluginSettingField[] = [
  { key: 'label', label: 'Label', type: 'text', default: 'follow-up' },
  { key: 'badges', label: 'Badges', type: 'toggle', default: true },
  {
    key: 'days',
    label: 'Days',
    type: 'choice',
    options: [
      { value: '7', label: 'A week' },
      { value: '14', label: 'Two weeks' },
    ],
  },
  { key: 'token', label: 'Token', type: 'secret' },
];

describe('plugin settings', () => {
  it('reads what’s stored, else each default, never a secret', () => {
    expect(pluginSettingValues(FIELDS, undefined)).toEqual({
      label: 'follow-up',
      badges: true,
      days: '7',
    });
    expect(
      pluginSettingValues(FIELDS, {
        label: 'later',
        badges: false,
        days: '30',
        token: 'leaked',
      }),
    ).toEqual({ label: 'later', badges: false, days: '7' });
  });

  it('takes only a value of the field’s type', () => {
    expect(checkPluginSetting(FIELDS[0]!, 'later')).toBe('later');
    expect(() => checkPluginSetting(FIELDS[1]!, 'yes')).toThrow(/on or off/);
    expect(() => checkPluginSetting(FIELDS[2]!, '30')).toThrow(/no choice 30/);
    expect(() => checkPluginSetting(FIELDS[3]!, 'secret')).toThrow(/keychain/);
  });
});
