import { shownShortcutGroups } from '../../shared/shortcut-editor';
import { usePlatform } from '../hooks/usePlatform';
import { useShortcutRecorder } from '../hooks/useShortcutRecorder';
import { useShortcutSearch } from '../hooks/useShortcutSearch';
import { ShortcutsEditorLayout } from '../layouts/ShortcutsEditorLayout';
import { ShortcutGroupPresenter } from '../presenters/ShortcutGroupPresenter';
import { ShortcutRowPresenter } from '../presenters/ShortcutRowPresenter';
import { Button, SearchField, SettingsEmpty, ToolButton } from '../primitives';
import {
  shortcutRowView,
  shortcutsEmptyNote,
  shortcutSearchPlaceholder,
  shortcutSearchValue,
} from '../view-models/shortcutRows';

/**
 * Settings › Keyboard: every bindable command, grouped, with its
 * keys. Click the keys to record new ones (`useShortcutRecorder`); the search
 * (`useShortcutSearch`) takes text, or with Record keys on a key press.
 */
export function ShortcutsEditorContainer() {
  const { platform, keymap } = usePlatform();
  const recorder = useShortcutRecorder();
  const { recording, overrides } = recorder;
  const { search, searchRef, setQuery, toggleByKeys, onKeyDown } =
    useShortcutSearch();
  const shown = shownShortcutGroups(search, keymap, platform);

  return (
    <ShortcutsEditorLayout
      search={
        <SearchField
          ref={searchRef}
          label="Search shortcuts"
          placeholder={shortcutSearchPlaceholder(search)}
          value={shortcutSearchValue(search, platform)}
          onChange={setQuery}
          onKeyDown={onKeyDown}
          recording={!!search.byKeys}
          trailing={
            <ToolButton
              icon="keyboard"
              label="Record keys"
              size="sm"
              pressed={!!search.byKeys}
              onClick={toggleByKeys}
            />
          }
        />
      }
      groups={
        shown.length > 0 ? (
          shown.map((group) => (
            <ShortcutGroupPresenter
              key={group.title}
              title={group.title}
              note={group.note}
            >
              {group.rows.map(({ id, match }) => (
                <ShortcutRowPresenter
                  key={id}
                  row={shortcutRowView(id, match, {
                    recording,
                    keymap,
                    overrides,
                    platform,
                  })}
                  onRecord={() => recorder.start(id)}
                  onKeyDown={(event) => recorder.onKeyDown(id, event)}
                  onBlur={() => recorder.onBlur(id)}
                  onReset={() => recorder.reset(id)}
                  onReplace={recorder.replace}
                  onCancel={recorder.cancel}
                />
              ))}
            </ShortcutGroupPresenter>
          ))
        ) : (
          <SettingsEmpty
            title={`No shortcuts match “${shortcutSearchValue(search, platform)}”`}
            note={shortcutsEmptyNote(search, platform)}
          />
        )
      }
      footer={
        <Button
          size="control"
          variant="raised"
          disabled={Object.keys(overrides).length === 0}
          onClick={recorder.resetAll}
        >
          Reset all shortcuts
        </Button>
      }
    />
  );
}
