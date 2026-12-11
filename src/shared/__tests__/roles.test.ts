import { describe, expect, it } from 'vitest';
import { MODULE_IDS } from '../modules';
import { modulesForRoles, pluginsForRoles, ROLES } from '../roles';

describe('roles', () => {
  it('every role turns on Rules, so anyone can shape their Inbox', () => {
    for (const role of ROLES)
      expect(modulesForRoles([role.id])).toContain('rules');
  });

  it('a developer needs only the core and Rules', () => {
    expect(modulesForRoles(['developer'])).toEqual(['rules']);
    expect(pluginsForRoles(['developer'])).toEqual([]);
  });

  it('several roles add up, each feature once', () => {
    expect(modulesForRoles(['productOwner', 'techLead'])).toEqual([
      'triage',
      'releases',
      'standup',
      'rules',
      'assistant',
      'aiApps',
    ]);
  });

  it('a contractor gets Plugins and the Invoice plugin, to read only', () => {
    expect(modulesForRoles(['contractor'])).toEqual(['rules', 'plugins']);
    expect(pluginsForRoles(['contractor'])).toEqual([
      { id: 'invoice', access: 'read' },
    ]);
  });

  it('Everything is every feature', () => {
    expect(modulesForRoles(['everything'])).toEqual(MODULE_IDS);
  });
});
