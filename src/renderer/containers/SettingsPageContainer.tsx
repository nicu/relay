import { useRef, useState, type ComponentType } from 'react';
import {
  DEFAULT_PREFERENCES,
  rowShown,
  type Preferences,
  type SettingRow,
} from '../../shared/settings';
import { matchIn } from '../../shared/text-match';
import { glassSupported } from '../../shared/window-frame';
import { useSettingsInfo } from '../data/useSettingsInfo';
import { useModelTest } from '../hooks/useModelTest';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useSettingsKeys } from '../hooks/useSettingsKeys';
import { useSettingsNavigation } from '../hooks/useSettingsNavigation';
import { useSettingsPageContext } from '../hooks/useSettingsPage';
import { useStore } from '../hooks/useStore';
import { SettingsLayout } from '../layouts/SettingsLayout';
import { SettingsPagePresenter } from '../presenters/SettingsPagePresenter';
import { SettingsPageTitle } from '../primitives';
import {
  sectionPage,
  type SettingsBarePage,
} from '../view-models/settingsPage';
import { LicensesContainer } from './LicensesContainer';
import {
  SettingsConfirmContainer,
  type SettingsConfirm,
} from './SettingsConfirmContainer';
import { SettingsRowContainer } from './SettingsRowContainer';
import { ShortcutsEditorContainer } from './ShortcutsEditorContainer';

const BARE_PAGES: Record<SettingsBarePage, ComponentType> = {
  shortcuts: ShortcutsEditorContainer,
  licenses: LicensesContainer,
};

/**
 * A settings page (`settings:<section>`, docs/settings.md): the section the
 * tab shows, its rows marking what the sidebar's search matches; opens on a
 * row or group from ⌘K, a link or a search result. Esc goes back to the app
 * (or first clears the search).
 */
export function SettingsPageContainer() {
  const { section, query, setQuery, flash, searchRef, showSection, back } =
    useSettingsPageContext();
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  const assistant = prefs.assistant;
  const theme = useStore('app.theme');
  const info = useSettingsInfo().data;
  const now = useNow();
  const frame = usePlatform();
  // Rows for another provider, platform or frame stay out, searches too.
  const shown = (row: SettingRow) =>
    rowShown(row, prefs, {
      platform: frame.platform,
      glass: glassSupported(frame),
      theme,
    });
  const [confirm, setConfirm] = useState<SettingsConfirm>();
  const contentRef = useRef<HTMLDivElement>(null);
  const pulsing = useSettingsNavigation(section, flash, contentRef);
  // The sidebar lists what a search finds; the page marks it in its rows.
  const searching = query.trim() !== '';

  // The Model page tests its endpoint once when shown, if the assistant is on.
  const { modelTest, testModel } = useModelTest(
    assistant.baseUrl,
    section === 'model' && assistant.provider !== 'off',
  );

  useSettingsKeys({
    searchRef,
    query,
    held: !!confirm,
    onClearQuery: () => setQuery(''),
    onBack: back,
  });

  const page = sectionPage(section);

  const rowNode = (row: SettingRow) => (
    <SettingsRowContainer
      key={row.id}
      row={row}
      prefs={prefs}
      info={info}
      now={now}
      match={searching ? matchIn(row.label, query) : undefined}
      flash={pulsing === row.id}
      weekStartsOn={prefs.weekStartsOn}
      modelTest={modelTest}
      onTestModel={testModel}
      onConfirm={setConfirm}
      onShowSection={showSection}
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
      <SettingsLayout
        contentRef={contentRef}
        header={
          <SettingsPageTitle
            title={page.title}
            description={page.description}
          />
        }
        page={<SettingsPagePresenter groups={groups} />}
      />
      {confirm && (
        <SettingsConfirmContainer
          confirm={confirm}
          onDone={() => setConfirm(undefined)}
        />
      )}
    </>
  );
}
