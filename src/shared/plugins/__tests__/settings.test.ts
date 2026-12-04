import { describe, expect, it } from 'vitest';
import type { PluginSettingField } from '../manifest';
import {
  cleanPluginSettings,
  missingSettings,
  pluginSettings,
  settingGroups,
} from '../settings';

const fields: PluginSettingField[] = [
  {
    key: 'issuer.name',
    label: 'Name',
    kind: 'text',
    group: 'From',
    required: true,
  },
  { key: 'issuer.address', label: 'Address', kind: 'multiline', group: 'From' },
  {
    key: 'rate',
    label: 'Rate',
    kind: 'number',
    group: 'Billing',
    required: true,
  },
  {
    key: 'dueDays',
    label: 'Due',
    kind: 'number',
    group: 'Billing',
    default: 30,
  },
  {
    key: 'dateFormat',
    label: 'Dates',
    kind: 'choice',
    group: 'Billing',
    choices: ['YYYY-MM-DD', 'DD.MM.YYYY'],
    default: 'YYYY-MM-DD',
  },
  { key: 'template', label: 'Template', kind: 'file', file: 'template.html' },
];
const manifest = { settings: fields };

describe('plugin settings', () => {
  it('reads every field, a default where nothing suits it', () => {
    expect(pluginSettings(manifest, undefined)).toEqual({
      'issuer.name': '',
      'issuer.address': '',
      dueDays: 30,
      dateFormat: 'YYYY-MM-DD',
    });
    expect(
      pluginSettings(manifest, {
        'issuer.name': 'Ana SRL',
        rate: 30,
        dueDays: 'soon',
        dateFormat: 'whenever',
        stray: 'kept nowhere',
      }),
    ).toEqual({
      'issuer.name': 'Ana SRL',
      'issuer.address': '',
      rate: 30,
      dueDays: 30,
      dateFormat: 'YYYY-MM-DD',
    });
  });

  it('keeps of a save only the manifest’s fields, numbers as numbers', () => {
    expect(
      cleanPluginSettings(manifest, {
        'issuer.name': '  Ana SRL ',
        'issuer.address': 'Street 1\nCity',
        rate: '30.5',
        dueDays: '',
        dateFormat: 'DD.MM.YYYY',
        template: '/Users/me/invoice.html',
        stray: 'dropped',
      }),
    ).toEqual({
      'issuer.name': 'Ana SRL',
      'issuer.address': 'Street 1\nCity',
      rate: 30.5,
      dateFormat: 'DD.MM.YYYY',
    });
    expect(
      cleanPluginSettings(manifest, { rate: 'lots', dateFormat: 'never' }),
    ).toEqual({});
  });

  it('names the required fields still empty', () => {
    expect(missingSettings(manifest, undefined).map((f) => f.key)).toEqual([
      'issuer.name',
      'rate',
    ]);
    expect(
      missingSettings(manifest, { 'issuer.name': ' ', rate: 0 }).map(
        (f) => f.key,
      ),
    ).toEqual(['issuer.name']);
    expect(
      missingSettings(manifest, { 'issuer.name': 'Ana', rate: 0 }),
    ).toEqual([]);
  });

  it('groups fields under their headings in the manifest’s order', () => {
    expect(
      settingGroups(manifest).map(({ group, fields }) => [
        group,
        fields.map((f) => f.key),
      ]),
    ).toEqual([
      ['From', ['issuer.name', 'issuer.address']],
      ['Billing', ['rate', 'dueDays', 'dateFormat']],
      [null, ['template']],
    ]);
  });
});
