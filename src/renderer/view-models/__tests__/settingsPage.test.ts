import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  searchSettings,
  type SettingsInfo,
} from '../../../shared/settings';
import type { UpdateStatus } from '../../../shared/updates';
import {
  accountView,
  activeSection,
  dangerConfirm,
  describedWith,
  rowSoon,
  searchPage,
  sectionPage,
  settingsNav,
  testFieldChoice,
  themeChoices,
  updateActions,
  updateStatusLine,
  weekDayChips,
} from '../settingsPage';

const offAssistant = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'off',
} as const;
const onAssistant = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'anthropic',
  model: 'claude',
} as const;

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
    expect(updateActions(status({ state: 'checking' }), handlers())).toEqual(
      [],
    );
  });

  it('downloads what’s available and links its notes', () => {
    const on = handlers();
    const update = status({
      state: 'available',
      method: 'install',
      latest: { version: '2', url: 'https://x' },
    } as never);
    const [download, notes] = updateActions(update, on);
    expect(download.label).toBe('Download');
    notes.onClick();
    expect(on.openNotes).toHaveBeenCalledWith('https://x');
  });

  it('opens the release where it can’t download', () => {
    const update = status({ state: 'available', method: 'page' } as never);
    expect(updateActions(update, handlers())[0].label).toBe('Open release');
  });

  it('tries the download again only if it knows what to get', () => {
    const on = handlers();
    const failed = status({
      state: 'error',
      latest: { version: '2', url: 'u' },
    } as never);
    updateActions(failed, on)[0].onClick();
    expect(on.download).toHaveBeenCalled();
    expect(updateActions(status({ state: 'error' }), on)[0].label).toBe(
      'Check now',
    );
  });

  it('restarts to install, or shows the file on macOS', () => {
    const ready = (method: string) =>
      status({ state: 'ready', method } as never);
    expect(updateActions(ready('install'), handlers())[0].label).toBe(
      'Restart to update',
    );
    expect(updateActions(ready('zip'), handlers())[0].label).toBe(
      'Show in Finder',
    );
  });
});

describe('row bits', () => {
  it('flags a row whose feature doesn’t exist yet', () => {
    const row = { id: 'x', label: 'X', control: { type: 'themes' } } as const;
    expect(rowSoon(row)).toBeUndefined();
    expect(rowSoon({ ...row, available: false })).toBe('Coming soon');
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

describe('testFieldChoice', () => {
  const info = {
    fields: [{ id: 'cf1', name: 'Testing' }],
    testField: 'cf1',
  } as unknown as SettingsInfo;

  it('shows what finding by name found', () => {
    expect(testFieldChoice(info, null).shown).toBe('Find by name · Testing');
  });

  it('shows the field picked, or its id when the site lost it', () => {
    expect(testFieldChoice(info, 'cf1').shown).toBe('Testing');
    expect(testFieldChoice(info, 'cf9').shown).toBe('cf9');
  });

  it('offers no separator before the site’s fields are known', () => {
    expect(testFieldChoice(undefined, null).options).toHaveLength(1);
    expect(testFieldChoice(info, null).options).toHaveLength(3);
  });
});

describe('the modal', () => {
  it('hides Settings › Assistant until a model is set up', () => {
    const ids = (assistant: typeof onAssistant | typeof offAssistant) =>
      settingsNav([], false, assistant).flatMap((group) =>
        group.items.map((item) => item.id),
      );
    expect(ids(offAssistant)).not.toContain('assistant');
    expect(ids(offAssistant)).toContain('model');
    expect(ids(onAssistant)).toContain('assistant');
  });

  it('opens a hidden section as General', () => {
    expect(sectionPage('assistant', offAssistant).title).toBe(
      sectionPage('general', offAssistant).title,
    );
  });

  it('counts hits and dims sections without any', () => {
    const results = searchSettings('theme');
    const items = settingsNav(results, true, onAssistant).flatMap(
      (group) => group.items,
    );
    expect(items.find((i) => i.id === 'appearance')?.hits).toBeGreaterThan(0);
    expect(items.some((i) => i.dimmed)).toBe(true);
  });

  it('lights no section while searching, and About for Licenses', () => {
    expect(activeSection('general', true)).toBeUndefined();
    expect(activeSection('licenses', false)).toBe('about');
    expect(activeSection('model', false)).toBe('model');
  });

  it('draws the editors’ pages bare', () => {
    expect(sectionPage('keyboard', onAssistant).groups).toEqual([
      { key: 'shortcuts', bare: 'shortcuts' },
    ]);
    expect(sectionPage('licenses', onAssistant).groups).toEqual([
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
