import { describe, expect, it } from 'vitest';
import {
  commandOn,
  MODULES_ALL,
  MODULES_NEW,
  moduleOfCommand,
  moduleOfPage,
  modulesAtFirstOpen,
  pageOn,
  readModules,
  settingsOn,
} from '../modules';

const only = (on: Partial<typeof MODULES_ALL>) => ({ ...MODULES_NEW, ...on });

describe('feature modules', () => {
  it('a fresh install starts with the core; one from before, and the demo, with everything', () => {
    expect(modulesAtFirstOpen({ before: false, demo: false })).toEqual(
      MODULES_NEW,
    );
    expect(modulesAtFirstOpen({ before: true, demo: false })).toEqual(
      MODULES_ALL,
    );
    expect(modulesAtFirstOpen({ before: false, demo: true })).toEqual(
      MODULES_ALL,
    );
  });

  it('the core’s commands always show, a module’s only while it’s on', () => {
    expect(commandOn(MODULES_NEW, 'issues.copyKey')).toBe(true);
    expect(commandOn(MODULES_NEW, 'nav.timesheet')).toBe(true);
    expect(commandOn(MODULES_NEW, 'timers.start')).toBe(true);
    expect(commandOn(MODULES_NEW, 'nav.triage')).toBe(false);
    expect(commandOn(MODULES_NEW, 'triage.acceptAll')).toBe(false);
    expect(commandOn(only({ triage: true }), 'triage.acceptAll')).toBe(true);
  });

  it('offers Turn on only for a module that’s off, Turn off only for one that’s on', () => {
    const triage = { module: 'triage' };
    expect(commandOn(MODULES_NEW, 'modules.enable', triage)).toBe(true);
    expect(commandOn(MODULES_NEW, 'modules.disable', triage)).toBe(false);
    expect(commandOn(MODULES_ALL, 'modules.enable', triage)).toBe(false);
    expect(commandOn(MODULES_ALL, 'modules.disable', triage)).toBe(true);
  });

  it('a command for several kinds belongs to its kind’s module', () => {
    expect(moduleOfCommand('automation.new', { kind: 'rule' })).toBe('rules');
    expect(moduleOfCommand('automation.new', { kind: 'playbook' })).toBe(
      'playbooks',
    );
    expect(moduleOfCommand('automation.new', { kind: 'skill' })).toBe(
      'assistant',
    );
    expect(moduleOfCommand('myWork.setView', { view: 'standup' })).toBe(
      'standup',
    );
    expect(moduleOfCommand('myWork.setView', { view: 'my-work' })).toBe(null);
  });

  it('pages and Settings follow their module', () => {
    expect(moduleOfPage('release:#4.2')).toBe('releases');
    expect(moduleOfPage('issue:NW-1')).toBe(null);
    expect(pageOn(MODULES_NEW, 'timesheet')).toBe(true);
    expect(pageOn(MODULES_NEW, 'rules')).toBe(false);
    // Activity, a debug view, is a feature too: off on a fresh install.
    expect(pageOn(MODULES_NEW, 'activity')).toBe(false);
    expect(settingsOn(MODULES_NEW, 'access')).toBe(false);
    expect(settingsOn(MODULES_NEW, 'model')).toBe(false);
    expect(settingsOn(MODULES_NEW, 'features')).toBe(true);
    expect(settingsOn(only({ aiApps: true }), 'access')).toBe(true);
  });

  it('reads what’s stored, a module it doesn’t name from the fallback', () => {
    expect(readModules({ triage: true, nonsense: true }, MODULES_NEW)).toEqual(
      only({ triage: true }),
    );
    expect(readModules('junk', MODULES_ALL)).toEqual(MODULES_ALL);
  });
});
