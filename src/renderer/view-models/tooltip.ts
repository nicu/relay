// What a control's tooltip says (its `data-tooltip`, `data-shortcut`), as
// rows of words and key caps, each cap lit while its key is held.

import {
  bindingKeys,
  capHeld,
  labelKeys,
  type HeldKeys,
} from '../../shared/keymap';
import type { Platform } from '../../shared/window-frame';
import type {
  TooltipCap,
  TooltipPart,
  TooltipRow,
} from '../primitives/Tooltip';

/** How long the pointer rests on a control before its tooltip shows. */
export const TOOLTIP_SHOW_MS = 400;
/**
 * For this long after one hid, the next shows at once: moving along a
 * toolbar doesn't wait at each button.
 */
export const HOVER_WARM_MS = 500;

/**
 * How long to wait before showing what's hovered (`rest`, its own delay):
 * none while another was shown a moment ago (`hiddenAt`, or still shown).
 */
export function hoverDelay(
  now: number,
  hiddenAt: number | undefined,
  rest: number,
) {
  return hiddenAt !== undefined && now - hiddenAt < HOVER_WARM_MS ? 0 : rest;
}

const lit = (keys: string[], held: HeldKeys): TooltipCap[] =>
  keys.map((key) => ({ key, lit: capHeld(key, held) }));

/**
 * A tooltip's rows: each line of `text`, keys written as copy writes them
 * (`{Mod+Enter} to send`, docs/copy.md › Platform text) drawn as caps, and
 * `shortcut` (a label, `⇧⌘C`) as caps after the first line's words.
 */
export function tooltipRows(
  text: string,
  shortcut: string | undefined,
  platform: Platform,
  held: HeldKeys,
): TooltipRow[] {
  const rows = text
    .split('\n')
    .map((line) =>
      line
        .split(/(\{[^{}\s]+\})/)
        .map((piece): TooltipPart | null => {
          const binding = /^\{([^{}\s]+)\}$/.exec(piece)?.[1];
          if (binding)
            return { caps: lit(bindingKeys(binding, platform), held) };
          const words = piece.trim();
          return words ? { text: words } : null;
        })
        .filter((part): part is TooltipPart => !!part),
    )
    .filter((row) => row.length > 0);
  const keys = shortcut ? labelKeys(shortcut) : [];
  if (!keys.length) return rows;
  const [first = [], ...rest] = rows;
  return [[...first, { caps: lit(keys, held) }], ...rest];
}
