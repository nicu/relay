import {
  BACKGROUND_PRESETS,
  FRAME_PRESETS,
  parseHex,
} from '../../shared/background';
import type { PreferenceKey, Preferences } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { setPref } from '../hooks/settingsCommands';
import { SettingsRowPresenter } from '../presenters/SettingsRowPresenter';
import { SeedPicker, Segmented, Switch, Slider } from '../primitives';
import {
  testFieldChoice,
  type SettingsRowOf,
} from '../view-models/settingsPage';
import { SettingsNumberContainer } from './SettingsNumberContainer';
import { SettingsSelectContainer } from './SettingsSelectContainer';
import { SettingsTextContainer } from './SettingsTextContainer';

/** A preference on or off. */
export function SettingsToggleRowContainer(props: SettingsRowOf<'toggle'>) {
  const { row, control, prefs } = props;
  return (
    <SettingsRowPresenter {...props}>
      <Switch
        label={row.label}
        checked={prefs[control.pref] === true}
        onChange={(checked) => void setPref(control.pref, checked)}
      />
    </SettingsRowPresenter>
  );
}

/** One of a preference's values, from a menu. */
export function SettingsSelectRowContainer(props: SettingsRowOf<'select'>) {
  const { row, control, prefs } = props;
  return (
    <SettingsRowPresenter {...props}>
      <SettingsSelectContainer
        label={row.label}
        options={control.options}
        value={prefs[control.pref]}
        onSelect={(value) =>
          void setPref(control.pref, value as Preferences[PreferenceKey])
        }
      />
    </SettingsRowPresenter>
  );
}

/** The app's colour. */
export function SettingsSeedRowContainer(props: SettingsRowOf<'seed'>) {
  const { row, control, prefs } = props;
  const pref = control.pref ?? 'seed';
  return (
    <SettingsRowPresenter {...props}>
      <SeedPicker
        testId={pref === 'seed' ? undefined : 'frame-accent-picker'}
        label={row.label}
        value={prefs[pref]}
        onChange={(value) => void setPref(pref, value)}
      />
    </SettingsRowPresenter>
  );
}

/** A 0 to 100 level by dragging: a contrast. */
export function SettingsSliderRowContainer(props: SettingsRowOf<'slider'>) {
  const { row, control, prefs } = props;
  return (
    <SettingsRowPresenter {...props}>
      <Slider
        testId={`slider-${control.pref}`}
        label={row.label}
        value={prefs[control.pref]}
        onChange={(value) => void setPref(control.pref, value)}
      />
    </SettingsRowPresenter>
  );
}

/** The custom frame's colour: presets, any colour, or its hex typed. */
export function SettingsFrameRowContainer(props: SettingsRowOf<'frame'>) {
  const { row, prefs } = props;
  const pick = (value: string) => void setPref('frameBackground', value);
  return (
    <SettingsRowPresenter {...props}>
      <SeedPicker
        testId="frame-picker"
        label={row.label}
        value={prefs.frameBackground}
        presets={FRAME_PRESETS}
        onChange={pick}
      />
      <SettingsTextContainer
        label={`${row.label} colour`}
        variant="number"
        value={prefs.frameBackground}
        placeholder="#000000"
        onSave={(typed) => {
          const hex = parseHex(typed);
          if (hex) pick(hex);
        }}
      />
    </SettingsRowPresenter>
  );
}

/**
 * A mode's background: presets drawn as that mode's sidebar and page, any
 * colour from the system's picker, or its hex typed.
 */
export function SettingsBackgroundRowContainer(
  props: SettingsRowOf<'background'>,
) {
  const { row, control, prefs } = props;
  const pref = BACKGROUND_PREF[control.mode];
  const pick = (value: string) => void setPref(pref, value);
  return (
    <SettingsRowPresenter {...props}>
      <SeedPicker
        testId={`background-picker-${control.mode}`}
        label={row.label}
        value={prefs[pref]}
        presets={BACKGROUND_PRESETS[control.mode]}
        preview={control.mode}
        onChange={pick}
      />
      <SettingsTextContainer
        label={`${row.label} colour`}
        variant="number"
        value={prefs[pref]}
        placeholder="#000000"
        onSave={(typed) => {
          const hex = parseHex(typed);
          if (hex) pick(hex);
        }}
      />
    </SettingsRowPresenter>
  );
}

const BACKGROUND_PREF = {
  dark: 'darkBackground',
  light: 'lightBackground',
} as const;

/** One of a preference's values, from a switch. */
export function SettingsSegmentedRowContainer(
  props: SettingsRowOf<'segmented'>,
) {
  const { row, control, prefs } = props;
  return (
    <SettingsRowPresenter {...props}>
      <Segmented
        label={row.label}
        options={control.options.map((option) => ({
          value: String(option.value),
          label: option.label,
        }))}
        value={String(prefs[control.pref])}
        onChange={(value) => {
          const option = control.options.find((o) => String(o.value) === value);
          if (option) {
            void setPref(
              control.pref,
              option.value as Preferences[PreferenceKey],
            );
          }
        }}
      />
    </SettingsRowPresenter>
  );
}

/** Words kept in a preference. */
export function SettingsTextRowContainer(props: SettingsRowOf<'text'>) {
  const { row, control, prefs, info } = props;
  const value = prefs[control.pref];
  return (
    <SettingsRowPresenter {...props}>
      <SettingsTextContainer
        label={row.label}
        value={typeof value === 'string' ? value : ''}
        onSave={(next) =>
          void runCommand('settings.set', { key: control.pref, value: next })
        }
        placeholder={
          (control.pref === 'testTemplate' && info?.testTemplate) ||
          control.placeholder
        }
      />
    </SettingsRowPresenter>
  );
}

/** A number kept in a preference. */
export function SettingsNumberRowContainer(props: SettingsRowOf<'number'>) {
  const { row, control, prefs } = props;
  const value = prefs[control.pref];
  return (
    <SettingsRowPresenter {...props}>
      <SettingsNumberContainer
        label={row.label}
        pref={control.pref}
        value={typeof value === 'number' ? value : control.min}
        min={control.min}
        max={control.max}
      />
    </SettingsRowPresenter>
  );
}

/** The field testing instructions go to: found by name, or picked. */
export function SettingsFieldPickerRowContainer(
  props: SettingsRowOf<'field-picker'>,
) {
  const { row, prefs, info } = props;
  const { options, shown } = testFieldChoice(info, prefs.testField);
  return (
    <SettingsRowPresenter {...props}>
      <SettingsSelectContainer
        label={row.label}
        options={options}
        value={prefs.testField}
        shown={shown}
        onSelect={(value) => void setPref('testField', value)}
      />
    </SettingsRowPresenter>
  );
}
