import { useRef, useState, type ComponentType } from 'react';
import { bindingLabel } from '../../shared/keymap';
import {
  DEFAULT_PREFERENCES,
  rowShown,
  searchSettings,
  type Preferences,
  type SettingRow,
} from '../../shared/settings';
import { matchIn } from '../../shared/text-match';
import { glassSupported } from '../../shared/window-frame';
import { useSettingsInfo } from '../data/useSettingsInfo';
import { useModelTest } from '../hooks/useModelTest';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { useSettingsKeys } from '../hooks/useSettingsKeys';
import {
  useSettingsNavigation,
  type SettingsRequest,
} from '../hooks/useSettingsNavigation';
import { useStore } from '../hooks/useStore';
import { SettingsLayout } from '../layouts/SettingsLayout';
import { SettingsNavPresenter } from '../presenters/SettingsNavPresenter';
import { SettingsPagePresenter } from '../presenters/SettingsPagePresenter';
import {
  Kbd,
  SearchField,
  SettingsPageTitle,
  SettingsSheet,
  Text,
} from '../primitives';
import {
  activeSection,
  noSettingsFound,
  searchPage,
  sectionPage,
  settingsNav,
  type SettingsBarePage,
} from '../view-models/settingsPage';
import { LicensesContainer } from './LicensesContainer';
import {
  SettingsConfirmContainer,
  type SettingsConfirm,
} from './SettingsConfirmContainer';
import { SettingsRowContainer } from './SettingsRowContainer';
import { ShortcutsEditorContainer } from './ShortcutsEditorContainer';

export type { SettingsRequest };

const BARE_PAGES: Record<SettingsBarePage, ComponentType> = {
  shortcuts: ShortcutsEditorContainer,
  licenses: LicensesContainer,
};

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
  const assistant = prefs.assistant;
  const theme = useStore('app.theme');
  const info = useSettingsInfo().data;
  const now = useNow();
  const frame = usePlatform();
  const { shortcutFor } = frame;
  // Rows for another provider, platform or frame stay out, searches too.
  const shown = (row: SettingRow) =>
    rowShown(row, prefs, {
      platform: frame.platform,
      glass: glassSupported(frame),
      theme,
    });
  const findKey = shortcutFor('page.find');
  const [confirm, setConfirm] = useState<SettingsConfirm>();
  const sheetRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const { section, query, setQuery, flash, showSection } =
    useSettingsNavigation(request, contentRef);
  const searching = query.trim() !== '';

  // The Model page tests its endpoint once when shown, if the assistant is on.
  const { modelTest, testModel } = useModelTest(
    assistant.baseUrl,
    section === 'model' && !searching && assistant.provider !== 'off',
  );

  // Focus moves into the sheet and comes back where it was on close.
  useReturnFocus(searchRef);
  useSettingsKeys({
    sheetRef,
    searchRef,
    query,
    held: !!confirm,
    onClearQuery: () => setQuery(''),
    onClose,
  });

  const results = searchSettings(query, shown);
  const page = searching ? searchPage(results, query) : sectionPage(section);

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
  const groups = page.groups.map((group) => {
    if (!('bare' in group))
      return { ...group, rows: group.rows.filter(shown).map(rowNode) };
    const Page = BARE_PAGES[group.bare];
    return { key: group.key, title: group.title, bare: true, rows: <Page /> };
  });

  return (
    <>
      <SettingsSheet
        sheetRef={sheetRef}
        label="Settings"
        closeLabel="Close settings"
        closeShortcut={bindingLabel('Escape', frame.platform)}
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
              trailing={!searching && findKey && <Kbd>{findKey}</Kbd>}
            />
          }
          nav={
            <SettingsNavPresenter
              groups={settingsNav(results, searching)}
              activeId={activeSection(section, searching)}
              onSelect={showSection}
            />
          }
          header={
            <SettingsPageTitle
              title={page.title}
              description={page.description}
            />
          }
          page={
            <SettingsPagePresenter
              groups={groups}
              empty={noSettingsFound(query)}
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
