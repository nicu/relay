import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  inSettings,
  settingsPage,
  settingsSectionOf,
} from '../../shared/pages';
import {
  currentRowId,
  currentSectionId,
  isSettingsPageId,
  sectionOfRow,
  type SettingsNavId,
  type SettingsSectionId,
} from '../../shared/settings';
import { pageOf } from '../../shared/tabs';
import { runCommand, useCommandHandler } from './useCommands';
import { FLASH_MS } from './useSettingsNavigation';
import type { Navigation } from './useNavigation';
import type { SettingsTarget } from '../view-models/settingsPage';

/**
 * What `settings.open` or a search result asked to show on the page: a row,
 * scrolled to and pulsed once, or a group, scrolled to.
 */
export interface SettingsFlash {
  row?: string;
  /** A group's key on the page (`settingsGroupKey`). */
  group?: string;
  /** A new one each time, so asking for the same one again shows it again. */
  at: number;
}

/** What the settings sidebar and the settings page share in a window. */
export interface SettingsPageState {
  section: SettingsSectionId;
  /** A section's page shows (not Rules, Errors… that live in Settings). */
  sectionShown: boolean;
  /** The sidebar's row lit: the section, or a page that lives in Settings. */
  active: SettingsNavId;
  query: string;
  setQuery: (query: string) => void;
  flash: SettingsFlash | undefined;
  /** The sidebar's search field: ⌘F and `settings.open` focus it. */
  searchRef: RefObject<HTMLInputElement | null>;
  /** Bumped when the search should take focus (it may not be drawn yet). */
  focusTick: number;
  /** A sidebar row: its section's page, or the page that lives in Settings. */
  showSection: (id: string) => void;
  /** A search result: its section, at its group or row; the search stays. */
  showResult: (target: SettingsTarget) => void;
  /** Back to app: `settings.close`. */
  back: () => void;
}

export const SettingsPageContext = createContext<SettingsPageState | null>(
  null,
);

/** The window's Settings state; only drawn while the settings sidebar shows. */
export function useSettingsPageContext() {
  const state = useContext(SettingsPageContext);
  if (!state) throw new Error('Settings drawn outside a settings page');
  return state;
}

// `settings.open` without a section returns to the section last shown.
let lastSection: SettingsSectionId = 'general';

/**
 * Settings as a page (docs/settings.md › Opening it): `settings.open` shows
 * a section in the tab already on Settings, else in a new tab; Back to app
 * (`settings.close`) returns to the page Settings was opened from, closing
 * a tab opened for it. Holds the search and the row a request pulses.
 * `shown` is the section on screen; `nav` the sidebar's row, set on the
 * pages that live in Settings too (Rules, Errors…).
 */
export function useSettingsPage(
  navigation: Navigation,
  shown: SettingsSectionId | null,
  nav: SettingsNavId | null,
): SettingsPageState {
  const [query, setQuery] = useState('');
  const [flash, setFlash] = useState<SettingsFlash>();
  const [focusTick, setFocusTick] = useState(0);
  const searchRef = useRef<HTMLInputElement | null>(null);
  // A tab opened for Settings → the tab it was opened from.
  const openedFrom = useRef(new Map<string, string>());

  useEffect(() => {
    if (shown) lastSection = shown;
  }, [shown]);
  // Leaving Settings drops its search.
  useEffect(() => {
    if (!nav) setQuery('');
  }, [nav]);
  // A request pulses once: a page drawn again later (another tab shown,
  // then this one) doesn't pulse it again.
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(undefined), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash]);

  const { go, show, openTab, tabs, activeTab } = navigation;

  useCommandHandler('settings.open', (params) => {
    // A section or row that moved (a link saved before) opens where it went.
    const section =
      currentSectionId(params?.section) ??
      sectionOfRow(params?.row) ??
      shown ??
      lastSection;
    const page = settingsPage(section);
    setQuery('');
    setFlash(
      params?.row
        ? { row: currentRowId(params.row), at: Date.now() }
        : undefined,
    );
    setFocusTick((tick) => tick + 1);
    if (nav) return go(page);
    const open = tabs.tabs.find((tab) => settingsSectionOf(pageOf(tab)));
    if (open) {
      show(open.id);
      if (pageOf(open) !== page)
        void runCommand('tabs.navigate', { id: open.id, page });
      return;
    }
    const from = activeTab?.id;
    void openTab(page, { quiet: true }).then((id) => {
      if (id && from) openedFrom.current.set(id, from);
    });
  });

  const back = useCallback(() => {
    const tab = activeTab;
    if (!tab || !inSettings(pageOf(tab))) return;
    // The page this tab showed before Settings.
    const before = tab.history
      .slice(0, tab.index)
      .reverse()
      .find((page) => !inSettings(page));
    if (before) return go(before);
    // A tab opened for Settings closes, showing the one it came from.
    const from = openedFrom.current.get(tab.id);
    const others = tabs.tabs.filter((t) => t.id !== tab.id);
    if (others.length > 0) {
      const to = others.find((t) => t.id === from);
      if (to) show(to.id);
      void runCommand('tabs.close', { ids: [tab.id] });
      return;
    }
    // The window's only tab: the page viewed last.
    const recent = tabs.recent.find((r) => !inSettings(r.page));
    go(recent?.page ?? 'inbox');
  }, [activeTab, tabs, go, show]);

  useCommandHandler('settings.close', back, !!nav);

  const showSection = useCallback(
    (id: string) => {
      setQuery('');
      setFlash(undefined);
      go(
        isSettingsPageId(id)
          ? id
          : settingsPage(currentSectionId(id) ?? 'general'),
      );
    },
    [go],
  );

  const showResult = useCallback(
    ({ section, group, row }: SettingsTarget) => {
      if (isSettingsPageId(section)) return go(section);
      setFlash({ group, row, at: Date.now() });
      go(settingsPage(section));
    },
    [go],
  );

  return useMemo(
    () => ({
      section: shown ?? lastSection,
      sectionShown: shown !== null,
      active: nav ?? lastSection,
      query,
      setQuery,
      flash,
      searchRef,
      focusTick,
      showSection,
      showResult,
      back,
    }),
    [shown, nav, query, flash, focusTick, showSection, showResult, back],
  );
}
