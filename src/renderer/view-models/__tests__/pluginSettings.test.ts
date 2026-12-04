import { describe, expect, it } from 'vitest';
import type { PluginSettingField } from '../../../shared/plugins/manifest';
import { pluginSettingsForm, pluginSettingsView } from '../pluginSettings';

const settings: PluginSettingField[] = [
  {
    key: 'client.name',
    label: 'Name',
    kind: 'text',
    group: 'Bill to',
    required: true,
  },
  {
    key: 'rate',
    label: 'Hourly rate',
    kind: 'number',
    group: 'Billing',
    required: true,
  },
  {
    key: 'dueDays',
    label: 'Due after',
    kind: 'number',
    group: 'Billing',
    default: 30,
  },
  {
    key: 'template',
    label: 'Template',
    kind: 'file',
    file: 'template.html',
    group: 'Template',
    names: { total: 'What’s to pay' },
  },
];
const manifest = { settings };

describe('a plugin’s settings dialog', () => {
  it('starts with what’s kept, else the defaults, every value as text', () => {
    expect(pluginSettingsForm(manifest, undefined)).toEqual({
      'client.name': '',
      rate: '',
      dueDays: '30',
      template: '',
    });
    expect(
      pluginSettingsForm(manifest, {
        'client.name': 'Client Inc.',
        rate: 30.5,
        template: '/Users/me/invoice.html',
      }),
    ).toMatchObject({ rate: '30.5', template: '' });
  });

  it('marks the required fields still empty, and Save waits for them', () => {
    const view = pluginSettingsView(manifest, {
      'client.name': 'Client Inc.',
      rate: ' ',
      dueDays: '30',
      template: '/Users/me/Invoices/invoice.html',
    });
    expect(view.missing).toEqual(['Billing: Hourly rate']);
    expect(view.groups.map((group) => group.heading)).toEqual([
      'Bill to',
      'Billing',
      'Template',
    ]);
    expect(view.perWorkspace).toBe(false);
    // No field names a tab: no tabs, every field shown.
    expect(view.tabs).toEqual([]);
    expect(view.tab).toBeNull();
    expect(
      pluginSettingsView({ ...manifest, settingsScope: 'workspace' }, {})
        .perWorkspace,
    ).toBe(true);
    const [rate] = view.groups[1].fields;
    expect(rate).toMatchObject({ label: 'Hourly rate *', missing: true });
    const [template] = view.groups[2].fields;
    expect(template).toMatchObject({
      fileName: 'template.html',
      names: [{ name: '{{total}}', about: 'What’s to pay' }],
    });
  });

  it('puts its fields on tabs: untabbed ones on the first, each tab its own groups', () => {
    const tabbed = {
      settings: settings.map((field) =>
        field.group === 'Template' ? { ...field, tab: 'Template' } : field,
      ),
    };
    // One tab named: the rest join it, so there's one tab, drawn as none.
    const one = pluginSettingsView(tabbed, {});
    expect(one.tabs).toEqual([]);
    expect(one.tab).toBeNull();
    expect(one.groups).toHaveLength(3);

    const two = {
      settings: tabbed.settings.map((field) =>
        field.tab ? field : { ...field, tab: 'Details' },
      ),
    };
    const details = pluginSettingsView(two, {});
    expect(details.tabs).toEqual(['Details', 'Template']);
    expect(details.tab).toBe('Details');
    expect(details.groups.map((group) => group.heading)).toEqual([
      'Bill to',
      'Billing',
    ]);
    // What's missing counts every tab's fields, shown or not.
    const template = pluginSettingsView(two, {}, 'Template');
    expect(template.groups.map((group) => group.heading)).toEqual(['Template']);
    expect(template.missing).toEqual(details.missing);
    expect(pluginSettingsView(two, {}, 'Gone').tab).toBe('Details');
  });
});
