import { useCallback, useEffect, useRef, useState } from 'react';
import { assistantSetUp } from '../../shared/assistant';
import {
  DEFAULT_PREFERENCES,
  SETTINGS,
  SETTINGS_NAV,
  searchSettings,
  settingsSection,
  type Preferences,
  type SettingRow,
  type SettingsSectionId,
} from '../../shared/settings';
import { plural } from '../../shared/format';
import { bindingLabel, isModPress } from '../../shared/keymap';
import { matchIn } from '../../shared/text-match';
import { useSettingsInfo } from '../data/useSettingsInfo';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { useStore } from '../hooks/useStore';
import { SettingsLayout } from '../layouts/SettingsLayout';
import { SettingsConfirmContainer } from './SettingsConfirmContainer';
import {
  SettingsNavPresenter,
  type SettingsNavEntry,
} from '../presenters/SettingsNavPresenter';
import {
  SettingsPagePresenter,
  type SettingsPageGroup,
} from '../presenters/SettingsPagePresenter';
import {
  Kbd,
  SearchField,
  SettingsPageTitle,
  SettingsSheet,
  Text,
  type IconName,
} from '../primitives';
import { LicensesContainer } from './LicensesContainer';
import { SearchOperatorsContainer } from './SearchOperatorsContainer';
import { ShortcutsEditorContainer } from './ShortcutsEditorContainer';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsRowContainer, type ModelTest } from './SettingsRowContainer';

/** What `settings.open` asked for; a new object each time it runs. */
export interface SettingsRequest {
  section?: SettingsSectionId;
  row?: string;
}

const ICONS: Record<SettingsSectionId, IconName> = {
  general: 'sliders',
  appearance: 'contrast',
  notifications: 'bell',
  keyboard: 'keyboard',
  search: 'search',
  jira: 'sync',
  projects: 'board',
  flow: 'flow',
  timesheet: 'calendar',
  repositories: 'repo',
  assistant: 'sparkle',
  model: 'sparkle',
  integrations: 'plug',
  data: 'database',
  about: 'info',
  licenses: 'info',
};

/** Matches the `--settings-flash` animation. */
const FLASH_MS = 1600;

// Reopening without a target returns to the section last shown.
let lastSection: SettingsSectionId = 'general';

function sectionOfRow(rowId: string | undefined) {
  if (!rowId) return undefined;
  return SETTINGS.find((section) =>
    section.groups.some((group) => group.rows.some((r) => r.id === rowId)),
  )?.id;
}

/**
 * The Settings modal: picks the section, searches every setting, opens on a
 * row from ⌘K or a link, and closes on Esc or ×.
 */
export function SettingsContainer({
  request,
  onClose,
}: {
  request: SettingsRequest;
  onClose: () => void;
}) {
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  const info = useSettingsInfo().data;
  const now = useNow();
  const { platform } = usePlatform();
  const [section, setSection] = useState<SettingsSectionId>(lastSection);
  const [query, setQuery] = useState('');
  const [flash, setFlash] = useState<string>();
  const flashing = useRef(flash);
  flashing.current = flash;
  const [confirm, setConfirm] = useState<SettingsConfirm>();
  const [seen, setSeen] = useState<SettingsRequest>();
  const sheetRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Test connection, shared by the Model page's rows (its models, the key);
  // a result for another endpoint than the current one is stale.
  const baseUrl = prefs.assistant.baseUrl;
  const [test, setTest] = useState<ModelTest & { url?: string }>({
    testing: false,
  });
  const testRun = useRef(0);
  const testModel = useCallback(() => {
    const run = ++testRun.current;
    setTest((last) => ({ ...last, testing: true }));
    void runCommand('assistant.testConnection', undefined).then(
      (result) => {
        if (run === testRun.current) {
          setTest({ testing: false, result, url: baseUrl });
        }
      },
      (error: unknown) => {
        if (run === testRun.current) {
          setTest({
            testing: false,
            error: error instanceof Error ? error.message : String(error),
            url: baseUrl,
          });
        }
      },
    );
  }, [baseUrl]);
  const modelTest: ModelTest =
    test.testing || test.url === baseUrl ? test : { testing: false };

  // Each `settings.open` (also while open) moves to its section and row.
  if (request !== seen) {
    setSeen(request);
    setSection(request.section ?? sectionOfRow(request.row) ?? lastSection);
    setQuery('');
    setFlash(request.row);
  }

  useEffect(() => {
    lastSection = section;
  }, [section]);

  // The Model page tests its endpoint once when shown, if the assistant is on.
  const assistantOn = prefs.assistant.provider !== 'off';
  const modelShown = section === 'model' && query.trim() === '';
  const tested = useRef(false);
  useEffect(() => {
    if (!modelShown || !assistantOn || tested.current) return;
    tested.current = true;
    testModel();
  }, [modelShown, assistantOn, testModel]);

  // Focus moves into the sheet and comes back where it was on close.
  useReturnFocus(searchRef);

  // A new page starts at the top, unless a row is being shown.
  useEffect(() => {
    if (flashing.current) return;
    contentRef.current?.scrollTo({ top: 0 });
  }, [section, query]);

  // Scroll the requested row into view and pulse it once.
  useEffect(() => {
    if (!flash) return;
    contentRef.current
      ?.querySelector(`[data-setting-row="${CSS.escape(flash)}"]`)
      ?.scrollIntoView({ block: 'center' });
    const timer = setTimeout(() => setFlash(undefined), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash, request]);

  // Esc closes (or first clears the search); Mod+F focuses the search. Only
  // for keys meant for the sheet, not for the palette or a dialog over it.
  // Bubble phase, so anything inside that handles a key first (a shortcut
  // being recorded, a menu's Esc) keeps it; keys pressed in a recorder (a
  // shortcut, the shortcuts search by keys) never reach the sheet.
  const keys = useRef({ query, confirm, onClose });
  keys.current = { query, confirm, onClose };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as Node | null;
      const inside =
        target === document.body || !!sheetRef.current?.contains(target);
      if (!inside || keys.current.confirm) return;
      if (target instanceof Element && target.closest('[data-recording]'))
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (target === searchRef.current && keys.current.query) setQuery('');
        else keys.current.onClose();
      } else if (
        isModPress(event, platform) &&
        event.key.toLowerCase() === 'f'
      ) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [platform]);

  const searching = query.trim() !== '';
  // Settings › Assistant (quick actions, code) only once a model is set up;
  // Model, where it's set up, always shows.
  const shownSection = (id: SettingsSectionId) =>
    id !== 'assistant' || assistantSetUp(prefs.assistant);
  const results = searchSettings(query).filter((r) =>
    shownSection(r.section.id),
  );
  const hits = new Map(results.map((r) => [r.section.id, r.rows.length]));

  const showSection = (id: string) => {
    setSection(id as SettingsSectionId);
    setQuery('');
  };

  const rowNode = (row: SettingRow) => (
    <SettingsRowContainer
      key={row.id}
      row={row}
      prefs={prefs}
      info={info}
      now={now}
      match={searching ? matchIn(row.label, query) : undefined}
      flash={flash === row.id}
      searching={searching}
      weekStartsOn={prefs.weekStartsOn}
      modelTest={modelTest}
      onTestModel={testModel}
      onConfirm={setConfirm}
      onShowSection={showSection}
      onClose={onClose}
    />
  );

  const nav = SETTINGS_NAV.map((group) => ({
    name: group.name,
    items: group.sections.filter(shownSection).map((id): SettingsNavEntry => {
      const count = hits.get(id) ?? 0;
      return {
        id,
        label: settingsSection(id).title,
        icon: ICONS[id],
        hits: searching ? count : undefined,
        dimmed: searching && count === 0,
      };
    }),
  }));

  let title: string;
  let description: string | undefined;
  let groups: SettingsPageGroup[];
  if (searching) {
    const total = results.reduce((sum, r) => sum + r.rows.length, 0);
    title = 'Search';
    description = `${plural(total, 'setting matches', 'settings match')} “${query.trim()}”`;
    groups = results.flatMap(({ section: found, rows }) => {
      // One card per group of the section, in registry order.
      const byGroup = new Map<string, SettingRow[]>();
      for (const { row, group } of rows) {
        byGroup.set(group, [...(byGroup.get(group) ?? []), row]);
      }
      return [...byGroup].map(([group, groupRows]) => ({
        key: `${found.id}:${group}`,
        title: found.title,
        crumb: group ? `› ${group}` : undefined,
        rows: groupRows.map(rowNode),
      }));
    });
  } else {
    // A hidden section (Assistant, with no model) opens as General.
    const page = settingsSection(shownSection(section) ? section : 'general');
    title = page.title;
    description = page.description;
    groups =
      page.id === 'keyboard'
        ? [{ key: 'shortcuts', bare: true, rows: <ShortcutsEditorContainer /> }]
        : page.id === 'search'
          ? [{ key: 'search', bare: true, rows: <SearchOperatorsContainer /> }]
          : page.id === 'licenses'
            ? [{ key: 'licenses', bare: true, rows: <LicensesContainer /> }]
            : page.groups.map((group, index) => ({
                key: `${index}:${group.title}`,
                title: group.title || undefined,
                crumb: group.note && `· ${group.note}`,
                rows: group.rows.map(rowNode),
              }));
  }

  return (
    <>
      <SettingsSheet
        sheetRef={sheetRef}
        label="Settings"
        closeLabel="Close settings"
        closeShortcut="Esc"
        onDismiss={onClose}
      >
        <SettingsLayout
          contentRef={contentRef}
          title={<Text variant="viewTitle">Settings</Text>}
          search={
            <SearchField
              ref={searchRef}
              label="Search settings"
              placeholder="Search settings"
              value={query}
              onChange={setQuery}
              trailing={
                !searching && <Kbd>{bindingLabel('Mod+F', platform)}</Kbd>
              }
            />
          }
          nav={
            <SettingsNavPresenter
              groups={nav}
              activeId={
                searching
                  ? undefined
                  : section === 'licenses'
                    ? 'about'
                    : section
              }
              onSelect={showSection}
            />
          }
          header={<SettingsPageTitle title={title} description={description} />}
          page={
            <SettingsPagePresenter
              groups={groups}
              empty={{
                title: `No settings match “${query.trim()}”.`,
                note: 'Try “sync”, “theme” or “rules”.',
              }}
            />
          }
        />
      </SettingsSheet>
      {confirm && (
        <SettingsConfirmContainer
          confirm={confirm}
          info={info}
          onDone={() => setConfirm(undefined)}
        />
      )}
    </>
  );
}
