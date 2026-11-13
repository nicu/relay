// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import { registerAppFeature } from '../app';
import {
  backgroundsFromSurfaces,
  DEFAULT_BACKGROUND,
} from '../../../shared/background';

vi.mock('electron', () => ({
  app: { on: () => undefined },
  clipboard: { writeText: () => undefined },
  dialog: { showMessageBox: async () => ({ response: 0 }) },
}));

/** Starts the app feature on what an earlier version stored. */
function start(stored: Record<string, unknown>) {
  const settings = new Map(Object.entries(stored));
  const stores = new StoreHub();
  registerAppFeature({
    commands: new CommandBus(),
    stores,
    windows: {},
    settings: { get: () => undefined, set: () => undefined },
    // The theme is the app's (app.db), whichever account is open.
    appSettings: {
      get: (key: string) => settings.get(key),
      set: (key: string, value: unknown) => settings.set(key, value),
    },
    scope: createScope(),
  } as unknown as AppContext);
  return { theme: stores.get('app.theme'), settings };
}

describe('themes before one theme', () => {
  it('turns Clay into Light with its cream as the backgrounds, Clay on', () => {
    const { theme, settings } = start({
      'app.theme': 'clay',
      'app.preferences': { accent: 'indigo', fontSize: 14 },
    });
    expect(theme).toBe('light');
    const warm = backgroundsFromSurfaces('warm', '#0f5257');
    expect(settings.get('app.preferences')).toEqual({
      fontSize: 14,
      clay: true,
      seed: '#0f5257',
      darkBackground: warm.dark,
      lightBackground: warm.light,
    });
    expect(settings.get('app.theme')).toBe('light');
  });

  it('turns Graphite with Mint into Dark on Graphite, Mint as the colour', () => {
    const { theme, settings } = start({
      'app.theme': 'graphite',
      'app.preferences': { accent: 'mint' },
    });
    expect(theme).toBe('dark');
    expect(settings.get('app.preferences')).toEqual({
      clay: false,
      seed: '#9fe8c4',
      darkBackground: DEFAULT_BACKGROUND.dark,
      lightBackground: DEFAULT_BACKGROUND.light,
    });
  });

  it('leaves Light, Dark and System as they are', () => {
    const { theme, settings } = start({
      'app.theme': 'dark',
      'app.preferences': { surfaces: 'tinted', seed: '#2e9e5b' },
    });
    expect(theme).toBe('dark');
    // `surfaces` waits for normalizePreferences to read it as backgrounds.
    expect(settings.get('app.preferences')).toEqual({
      surfaces: 'tinted',
      seed: '#2e9e5b',
    });
  });
});
