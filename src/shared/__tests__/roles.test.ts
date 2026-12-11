import { describe, expect, it } from 'vitest';
import { MODULE_IDS } from '../modules';
import { modulesForRoles, pluginsForRoles } from '../roles';

describe('roles', () => {
  it('a developer needs only the core', () => {
    expect(modulesForRoles(['developer'])).toEqual([]);
    expect(pluginsForRoles(['developer'])).toEqual([]);
  });

  it('several roles add up, each feature once', () => {
    expect(modulesForRoles(['productOwner', 'techLead'])).toEqual([
      'triage',
      'releases',
      'standup',
      'assistant',
      'aiApps',
    ]);
  });

  it('a contractor gets Plugins and the Invoice plugin, to read only', () => {
    expect(modulesForRoles(['contractor'])).toEqual(['plugins']);
    expect(pluginsForRoles(['contractor'])).toEqual([
      { id: 'invoice', access: 'read' },
    ]);
  });

  it('Everything is every feature', () => {
    expect(modulesForRoles(['everything'])).toEqual(MODULE_IDS);
  });
});
