import { describe, expect, it } from 'vitest';
import { NO_KEYS_HELD } from '../../../shared/keymap';
import {
  HOVER_WARM_MS,
  hoverDelay,
  TOOLTIP_SHOW_MS,
  tooltipRows,
} from '../tooltip';

describe('a tooltip’s rows', () => {
  it('is the label, then its shortcut as caps', () => {
    expect(tooltipRows('Copy issue URL', '⇧⌘,', 'macos', NO_KEYS_HELD)).toEqual(
      [
        [
          { text: 'Copy issue URL' },
          {
            caps: [
              { key: '⇧', lit: false },
              { key: '⌘', lit: false },
              { key: ',', lit: false },
            ],
          },
        ],
      ],
    );
  });

  it('lights the caps held: ⌘ and ⇧, not ,', () => {
    const held = { ...NO_KEYS_HELD, meta: true, shift: true };
    const [[, keys]] = tooltipRows('Copy issue URL', '⇧⌘,', 'macos', held);
    expect(keys).toEqual({
      caps: [
        { key: '⇧', lit: true },
        { key: '⌘', lit: true },
        { key: ',', lit: false },
      ],
    });
  });

  it('draws keys written in its text, a row per line, for the platform', () => {
    const text =
      '{Enter} to submit comment\n{Alt+Enter} to submit comment and resolve the thread';
    expect(tooltipRows(text, undefined, 'windows', NO_KEYS_HELD)).toEqual([
      [{ caps: [{ key: 'Enter', lit: false }] }, { text: 'to submit comment' }],
      [
        {
          caps: [
            { key: 'Alt', lit: false },
            { key: 'Enter', lit: false },
          ],
        },
        { text: 'to submit comment and resolve the thread' },
      ],
    ]);
    const [, [mac]] = tooltipRows(text, undefined, 'macos', NO_KEYS_HELD);
    expect(mac).toEqual({
      caps: [
        { key: '⌥', lit: false },
        { key: '↵', lit: false },
      ],
    });
  });

  it('is only the label with no shortcut', () => {
    expect(tooltipRows('Close', undefined, 'linux', NO_KEYS_HELD)).toEqual([
      [{ text: 'Close' }],
    ]);
  });
});

describe('how long a tooltip waits', () => {
  it('waits its rest the first time', () => {
    expect(hoverDelay(1000, undefined, TOOLTIP_SHOW_MS)).toBe(TOOLTIP_SHOW_MS);
  });

  it('shows at once just after another hid', () => {
    expect(hoverDelay(1000, 1000 - HOVER_WARM_MS + 1, TOOLTIP_SHOW_MS)).toBe(0);
  });

  it('waits again once the pointer has been away a while', () => {
    expect(hoverDelay(1000, 1000 - HOVER_WARM_MS, TOOLTIP_SHOW_MS)).toBe(
      TOOLTIP_SHOW_MS,
    );
  });
});
