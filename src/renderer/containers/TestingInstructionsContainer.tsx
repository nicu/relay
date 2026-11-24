import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useSettingsInfo } from '../data/useSettingsInfo';
import { setPref } from '../hooks/settingsCommands';
import { useStore } from '../hooks/useStore';
import { TestingInstructionsPresenter } from '../presenters/TestingInstructionsPresenter';
import {
  testFieldChoice,
  testTemplatePlaceholder,
} from '../view-models/testingInstructions';
import { SettingsSelectContainer } from './SettingsSelectContainer';
import { SettingsTextContainer } from './SettingsTextContainer';

/**
 * The Testing instructions condition's field (found by name, or picked
 * from the site's) and template (preferences `testField`, `testTemplate`):
 * its value's picker in a rule, and `rules.editTestingInstructions`' dialog.
 * Each saves as it changes.
 */
export function TestingInstructionsContainer() {
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const info = useSettingsInfo().data;
  const { options, shown } = testFieldChoice(info, prefs.testField);
  return (
    <TestingInstructionsPresenter
      field={
        <SettingsSelectContainer
          label="Testing instructions field"
          options={options}
          value={prefs.testField}
          shown={shown}
          onSelect={(value) => void setPref('testField', value)}
        />
      }
      template={
        <SettingsTextContainer
          label="Testing instructions template"
          value={prefs.testTemplate ?? ''}
          placeholder={testTemplatePlaceholder(info)}
          onSave={(next) => void setPref('testTemplate', next || null)}
        />
      }
    />
  );
}
