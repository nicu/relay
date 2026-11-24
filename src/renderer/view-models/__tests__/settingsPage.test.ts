import { describe, expect, it, vi } from 'vitest';
import { searchSettings } from '../../../shared/settings';
import type { UpdateStatus } from '../../../shared/updates';
import {
  accountView,
  activeSection,
  dangerConfirm,
  describedWith,
  searchPage,
  sectionPage,
  settingsNav,
  toolsOnText,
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
  it('counts the tools on under Choose tools…', () => {
    expect(toolsOnText(3, [])).toBe('All 3 tools on');
    expect(toolsOnText(3, ['a'])).toBe('2 of 3 tools on');
  });

  it('says the server is off whatever its last state', () => {
    const status = {
      listening: true,
      port: 47824,
      clients: [],
      tools: [],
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

describe('the modal', () => {
  it('lists every section, Access and AI model whether or not a model is set', () => {
    const ids = settingsNav([], false).flatMap((group) =>
      group.items.map((item) => item.id),
    );
    expect(ids).toEqual(
      expect.arrayContaining(['schedule', 'model', 'access']),
    );
    expect(ids).not.toContain('licenses');
  });

  it('counts hits and dims sections without any', () => {
    const results = searchSettings('theme');
    const items = settingsNav(results, true).flatMap((group) => group.items);
    expect(items.find((i) => i.id === 'appearance')?.hits).toBeGreaterThan(0);
    expect(items.some((i) => i.dimmed)).toBe(true);
  });

  it('lights no section while searching, and About for Licenses', () => {
    expect(activeSection('general', true)).toBeUndefined();
    expect(activeSection('licenses', false)).toBe('about');
    expect(activeSection('model', false)).toBe('model');
  });

  it('draws the editors’ pages bare, beside the rows of their section', () => {
    const keyboard = sectionPage('keyboard').groups;
    expect(keyboard[0]).toHaveProperty('rows');
    expect(keyboard[1]).toMatchObject({ bare: 'shortcuts', title: 'In Relay' });
    expect(sectionPage('licenses').groups).toEqual([
      { key: 'licenses', bare: 'licenses' },
    ]);
  });

  it('says how many settings a search matched, by group', () => {
    const page = searchPage(searchSettings('theme'), ' theme ');
    expect(page.title).toBe('Search');
    expect(page.description).toMatch(/“theme”$/);
    expect(page.groups.length).toBeGreaterThan(0);
    expect(page.groups[0].key).toContain(':');
  });
});
