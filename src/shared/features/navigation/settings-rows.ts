// Settings › Keyboard: the shortcut from any app, and the keymap editor.

import { settingRow } from '../../preferences';

export const NAVIGATION_ROWS = [
  settingRow({
    section: 'keyboard',
    group: 'keyboard.anywhere',
    order: 10,
    id: 'keyboard.spotlightShortcut',
    label: 'Search from anywhere',
    paletteLabel: 'Global search shortcut',
    description:
      'Brings Relay to the front with its command menu open, from any app, while Relay runs.',
    control: {
      type: 'segmented',
      pref: 'spotlightShortcut',
      options: [
        { label: 'Off', value: 'off' },
        { label: 'keys', value: 'Alt+Space' },
        { label: 'keys', value: 'Control+Space' },
        { label: 'keys', value: 'Shift+CommandOrControl+Space' },
      ],
    },
  }),
  settingRow({
    section: 'keyboard',
    group: 'keyboard.inRelay',
    order: 10,
    id: 'keyboard.shortcuts',
    paletteLabel: 'Keyboard shortcuts',
    label: 'Shortcuts',
    control: { type: 'shortcuts' },
  }),
];
