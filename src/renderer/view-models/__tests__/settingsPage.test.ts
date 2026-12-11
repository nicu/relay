import { describe, expect, it, vi } from 'vitest';
import { MODULES_ALL, MODULES_CORE } from '../../../shared/modules';
import { APP_ROWS } from '../../../shared/features/app/settings-rows';
import { searchSettings } from '../../../shared/settings';
import type { UpdateStatus } from '../../../shared/updates';
import {
  accountView,
  dangerConfirm,
  describedWith,
  sectionPage,
  selectOptions,
  settingsNav,
  settingsResults,
  mcpStatusLine,
  themeChoices,
  updateActions,
  updateStatusLine,
  weekDayChips,
} from '../settingsPage';

const handlers = () => ({
  check: vi.fn(),
  download: vi.fn(),
  install: vi.fn(),
  openNotes: vi.fn(),
});
const status = (over: Partial<UpdateStatus>) =>
  ({ state: 'idle', version: '1.0.0', ...over }) as UpdateStatus;

describe('updateStatusLine', () => {
  const found = { version: '1.2.0', url: '', publishedAt: '' };

  it('says when this build installs updates without a signature check', () => {
    const unsigned = status({
      state: 'available',
      latest: found,
      unsigned: true,
    });
    expect(updateStatusLine(unsigned, 0).text).toBe(
      'Relay 1.2.0 is available · unsigned build',
    );
    const signed = status({
      state: 'available',
      latest: found,
      unsigned: false,
    });
    expect(updateStatusLine(signed, 0).text).toBe('Relay 1.2.0 is available');
  });

  it('says why a release was refused', () => {
    const refused = status({
      state: 'error',
      error: 'The update isn’t signed. It wasn’t installed.',
    });
    expect(updateStatusLine(refused, 0)).toEqual({
      tone: 'bad',
      text: 'The update isn’t signed. It wasn’t installed.',
    });
  });
});

describe('updateActions', () => {
  it('offers nothing while it works', () => {
    expect(
      updateActions(status({ state: 'checking' }), handlers(), 'macos'),
    ).toEqual([]);
  });

  it('downloads what’s available and links its notes', () => {
    const on = handlers();
    const update = status({
      state: 'available',
      method: 'install',
      latest: { version: '2', url: 'https://x' },
    } as never);
    const [download, notes] = updateActions(update, on, 'macos');
    expect(download.label).toBe('Download');
    notes.onClick();
    expect(on.openNotes).toHaveBeenCalledWith('https://x');
  });

  it('opens the release where it can’t download', () => {
    const update = status({ state: 'available', method: 'page' } as never);
    expect(updateActions(update, handlers(), 'macos')[0].label).toBe(
      'Open release',
    );
  });

  it('tries the download again only if it knows what to get', () => {
    const on = handlers();
    const failed = status({
      state: 'error',
      latest: { version: '2', url: 'u' },
    } as never);
    updateActions(failed, on, 'macos')[0].onClick();
    expect(on.download).toHaveBeenCalled();
    expect(
      updateActions(status({ state: 'error' }), on, 'macos')[0].label,
    ).toBe('Check now');
  });

  it('restarts to install, or shows the file on macOS', () => {
    const ready = (method: string) =>
      status({ state: 'ready', method } as never);
    expect(updateActions(ready('install'), handlers(), 'macos')[0].label).toBe(
      'Restart to update',
    );
    expect(updateActions(ready('zip'), handlers(), 'macos')[0].label).toBe(
      'Show in Finder',
    );
    expect(updateActions(ready('zip'), handlers(), 'windows')[0].label).toBe(
      'Show in Explorer',
    );
  });
});

describe('row bits', () => {
  it('says the server is off whatever its last state', () => {
    const status = {
      listening: true,
      port: 47824,
      clients: [],
    };
    expect(mcpStatusLine(status, false).text).toBe('Off');
    expect(mcpStatusLine(status, true).text).toBe(
      'Listening on 127.0.0.1:47824',
    );
  });

  it('joins a description and its live value', () => {
    expect(describedWith('Size', '2 MB')).toBe('Size · 2 MB');
    expect(describedWith(undefined, undefined)).toBeUndefined();
  });

  it('selects the theme in use', () => {
    const picked = themeChoices('dark').filter((theme) => theme.selected);
    expect(picked.map((theme) => theme.id)).toEqual(['dark']);
  });

  it('lights the chosen days, in the week’s order', () => {
    const chips = weekDayChips(1, [1, 0]);
    expect(chips[0]).toMatchObject({ value: 1, on: true });
    expect(chips[1]).toMatchObject({ value: 2, on: false });
    expect(chips.at(-1)).toMatchObject({ value: 0, on: true });
  });

  it('shows who’s connected, and nobody otherwise', () => {
    expect(accountView({ status: 'signedOut' } as never)).toBeUndefined();
    const view = accountView({
      status: 'connected',
      account: { id: '1', name: 'Ana' },
      site: { name: 'Acme', url: 'https://acme.atlassian.net' },
    } as never);
    expect(view).toMatchObject({ name: 'Ana', site: 'acme.atlassian.net' });
  });

  it('drops the button’s dots from its confirmation', () => {
    const confirm = dangerConfirm('Sign out', {
      label: 'Sign out…',
      confirm: 'Sure?',
      command: 'jira.disconnect',
    });
    expect(confirm).toMatchObject({
      title: 'Sign out?',
      confirmLabel: 'Sign out',
      detail: 'Sure?',
    });
  });
});

describe('the settings sidebar', () => {
  it('lists every section, Access and AI model whether or not a model is set', () => {
    const ids = settingsNav().flatMap((group) =>
      group.items.map((item) => item.id),
    );
    expect(ids).toEqual(
      expect.arrayContaining(['schedule', 'model', 'access']),
    );
    expect(ids).not.toContain('licenses');
  });

  it('lists Trusted sites under Automation only once there is one', () => {
    const automation = (sites: string[]) =>
      settingsNav({
        shown: (row) => row.shownWhen !== 'browserSites' || sites.length > 0,
      })
        .find((group) => group.name === 'Automation')!
        .items.map((item) => item.id);
    expect(automation([])).not.toContain('sites');
    expect(automation(['github.com'])).toContain('sites');
  });

  it('lists Rules, Playbooks and Skills under Automation; Skills only with a model', () => {
    const automation = (assistantOn: boolean) =>
      settingsNav({ assistantOn })
        .find((group) => group.name === 'Automation')!
        .items.map((item) => item.label);
    // Every row shown here, so Trusted sites too (its own test below).
    expect(automation(true)).toEqual([
      'Rules',
      'Playbooks',
      'Skills',
      'Trusted sites',
    ]);
    expect(automation(false)).toEqual(['Rules', 'Playbooks', 'Trusted sites']);
  });

  it('leaves out an empty Errors or Captures, but for the one shown', () => {
    const ids = (active?: 'errors') =>
      settingsNav({ empty: ['errors', 'captures'], active }).flatMap((group) =>
        group.items.map((item) => item.id),
      );
    expect(ids()).not.toContain('errors');
    expect(ids()).not.toContain('captures');
    expect(ids('errors')).toContain('errors');
  });

  it('lists Features, and only the sections and pages of the modules that are on', () => {
    const ids = settingsNav({ modules: MODULES_CORE }).flatMap((group) =>
      group.items.map((item) => item.id),
    );
    expect(ids).toContain('features');
    expect(ids).toContain('timesheet');
    for (const off of ['rules', 'playbooks', 'model', 'access', 'plugins'])
      expect(ids).not.toContain(off);
    // Nor does its search find them.
    const found = settingsResults(searchSettings('mcp'), 'mcp', {
      modules: MODULES_CORE,
    }).map((result) => result.section);
    expect(found).not.toContain('access');
  });

  it('finds a page that lives in Settings by its name or its group', () => {
    const pages = (query: string) =>
      settingsResults(searchSettings(query), query)
        .filter((r) => r.kind === 'section')
        .map((r) => r.section);
    expect(pages('rules')).toContain('rules');
    expect(pages('diagnostics')).toEqual(
      expect.arrayContaining(['errors', 'captures', 'activity']),
    );
    // Nothing typed: no page.
    expect(settingsResults([], '')).toEqual([]);
  });

  it('lists a search’s sections, each with its matching groups and rows under it', () => {
    const results = settingsResults(searchSettings('theme'));
    expect(results[0].kind).toBe('section');
    // Every group or row sits under its own section's heading.
    let section = results[0].section;
    for (const result of results) {
      if (result.kind === 'section') section = result.section;
      else expect(result.section).toBe(section);
    }
    const row = results.find((r) => r.kind === 'row')!;
    expect(row.key).toBe(`${row.section}/${row.row}`);
  });

  it('draws the editors’ pages bare, beside the rows of their section', () => {
    const keyboard = sectionPage('keyboard').groups;
    expect(keyboard[0]).toHaveProperty('rows');
    expect(keyboard[1]).toMatchObject({ bare: 'shortcuts', title: 'In Relay' });
    expect(sectionPage('licenses').groups).toEqual([
      { key: 'licenses', bare: 'licenses' },
    ]);
  });
});

describe('selectOptions', () => {
  const openTo = APP_ROWS.find((row) => row.id === 'general.openTo')
    ?.control as Parameters<typeof selectOptions>[0];
  const values = (value: unknown, modules = MODULES_CORE) =>
    selectOptions(openTo, value, modules).map((option) => option.value);

  it('offers Open to only the pages whose feature is on', () => {
    expect(values('last')).toEqual(['last', 'inbox', 'my-work', 'timesheet']);
    expect(values('last', MODULES_ALL)).toEqual(
      openTo.options.map((option) => option.value),
    );
  });

  it('keeps the page chosen while its feature is off, never a blank', () => {
    expect(values('releases')).toContain('releases');
    expect(values('releases')).not.toContain('rules');
  });
});
