import { useErrors } from '../data/useErrors';
import { useCaptures } from '../data/useCaptures';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { assistantOn as assistantShown } from '../../shared/assistant';
import {
  DEFAULT_PREFERENCES,
  rowShown,
  searchSettings,
  type Preferences,
  type SettingRow,
  type SettingsNavId,
} from '../../shared/settings';
import { glassSupported } from '../../shared/window-frame';
import { usePlatform } from '../hooks/usePlatform';
import { useSettingsPageContext } from '../hooks/useSettingsPage';
import { useStore } from '../hooks/useStore';
import { SettingsSidebarLayout } from '../layouts/SettingsSidebarLayout';
import { SettingsNavPresenter } from '../presenters/SettingsNavPresenter';
import { SettingsResultsPresenter } from '../presenters/SettingsResultsPresenter';
import { Kbd, NavRow, SearchField } from '../primitives';
import {
  noSettingsFound,
  settingsNav,
  settingsResults,
  type SettingsResult,
} from '../view-models/settingsPage';
import { SidebarStatusContainer } from './SidebarStatusContainer';

/**
 * The sidebar while a settings page shows (docs/settings.md › Drawing it),
 * as Linear's: Back to app, the search across every setting, then the
 * sections and the pages that live in Settings (Rules, Errors…); while searching, what it found instead: each section, its
 * matching groups and rows under it, one picked shown on its page (↑ ↓
 * and ↵ from the search too). On the rail: Back and the sections' icons.
 */
export function SettingsSidebarContainer({ compact }: { compact: boolean }) {
  const {
    active,
    sectionShown,
    query,
    setQuery,
    searchRef,
    focusTick,
    showSection,
    showResult,
    back,
  } = useSettingsPageContext();
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  const theme = useStore('app.theme');
  const frame = usePlatform();
  const findKey = frame.shortcutFor('page.find');
  const backKey = frame.shortcutFor('settings.close');
  const searching = query.trim() !== '';
  const shown = (row: SettingRow) =>
    rowShown(row, prefs, {
      platform: frame.platform,
      glass: glassSupported(frame),
      theme,
    });
  // Skills goes with the model, as its page does.
  const assistantOn = assistantShown(prefs);
  // Errors and Captures wait for something to show (their badge and ⌘K
  // open them meanwhile).
  const errors = useErrors(null).data?.items;
  const captures = useCaptures().data;
  const empty: SettingsNavId[] = [
    ...(errors?.length === 0 ? (['errors'] as const) : []),
    ...(captures?.length === 0 ? (['captures'] as const) : []),
  ];
  const results = searching
    ? settingsResults(searchSettings(query, shown), query, {
        assistantOn,
        modules: prefs.modules,
      })
    : [];
  // The result picked or under the arrows; a new search starts with none.
  const [cursor, setCursor] = useState<{ query: string; key: string }>();
  const activeKey = cursor?.query === query ? cursor.key : undefined;
  const pick = (result: SettingsResult) => {
    setCursor({ query, key: result.key });
    showResult(result);
  };
  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    // Esc clears the search first, on any page the sidebar shows with.
    if (event.key === 'Escape' && searching) {
      event.preventDefault();
      setQuery('');
      return;
    }
    if (!searching || results.length === 0) return;
    const at = results.findIndex((r) => r.key === activeKey);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next =
        at < 0
          ? step > 0
            ? 0
            : results.length - 1
          : (at + step + results.length) % results.length;
      setCursor({ query, key: results[next].key });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      pick(results[Math.max(at, 0)]);
    }
  };

  // `settings.open` puts the cursor in the search, as the modal did.
  useEffect(() => {
    if (focusTick > 0) searchRef.current?.focus();
  }, [focusTick, searchRef]);

  return (
    <SettingsSidebarLayout
      back={
        <NavRow
          testId="settings-back"
          icon="back"
          label="Back to app"
          shortcut={compact ? undefined : backKey}
          compact={compact}
          onSelect={back}
        />
      }
      takesFind={sectionShown}
      search={
        !compact && (
          <SearchField
            ref={searchRef}
            label="Search settings"
            placeholder="Search…"
            value={query}
            onChange={setQuery}
            onKeyDown={onSearchKey}
            trailing={!searching && findKey && <Kbd>{findKey}</Kbd>}
          />
        )
      }
      nav={
        searching && !compact ? (
          <SettingsResultsPresenter
            results={results}
            activeKey={activeKey}
            empty={noSettingsFound(query)}
            onPick={pick}
          />
        ) : (
          <SettingsNavPresenter
            groups={settingsNav({
              assistantOn,
              modules: prefs.modules,
              shown,
              empty,
              active,
            })}
            activeId={active}
            compact={compact}
            onSelect={showSection}
          />
        )
      }
      footer={<SidebarStatusContainer compact={compact} />}
    />
  );
}
