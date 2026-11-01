import { useRef, useState, type ComponentType } from 'react';
import {
  DEFAULT_PREFERENCES,
  searchSettings,
  type Preferences,
  type SettingRow,
} from '../../shared/settings';
import { bindingLabel } from '../../shared/keymap';
import { matchIn } from '../../shared/text-match';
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
  sectionShown,
  settingsNav,
  type SettingsBarePage,
} from '../view/settingsShape';
import { LicensesContainer } from './LicensesContainer';
import { SearchOperatorsContainer } from './SearchOperatorsContainer';
import {
  SettingsConfirmContainer,
  type SettingsConfirm,
} from './SettingsConfirmContainer';
import { SettingsRowContainer } from './SettingsRowContainer';
import { ShortcutsEditorContainer } from './ShortcutsEditorContainer';

export type { SettingsRequest };

const BARE_PAGES: Record<SettingsBarePage, ComponentType> = {
  shortcuts: ShortcutsEditorContainer,
  search: SearchOperatorsContainer,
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
  const info = useSettingsInfo().data;
  const now = useNow();
  const { platform } = usePlatform();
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

  const results = searchSettings(query).filter((r) =>
    sectionShown(r.section.id, assistant),
  );
  const page = searching
    ? searchPage(results, query)
    : sectionPage(section, assistant);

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
    if (!('bare' in group)) return { ...group, rows: group.rows.map(rowNode) };
    const Page = BARE_PAGES[group.bare];
    return { key: group.key, bare: true, rows: <Page /> };
  });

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
              groups={settingsNav(results, searching, assistant)}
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
