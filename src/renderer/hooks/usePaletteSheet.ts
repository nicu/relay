import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { closeMenu } from './menuHost';
import { holdFocus } from '../primitives';

/** A palette sheet's open state and the row the keyboard is on. */
export interface PaletteSheet {
  open: boolean;
  /**
   * Opens it, remembering where focus was, on the first row. The query of
   * the sheet it replaced, if one was open (⌘K → ⌘P keeps what was typed).
   */
  show: () => string | undefined;
  /** What it holds typed now, for the sheet that may replace it. */
  track: (query: string) => void;
  /** Closes it and gives focus back to where it was. */
  close: () => void;
  activeId?: string;
  /** `undefined` goes back to the first row. */
  setActiveId: (id: string | undefined) => void;
}

/** A window's open sheet: one at a time, so ⌘P replaces ⌘K and back. */
interface OpenSheet {
  /** Closes it without moving focus: the sheet replacing it has it. */
  hide: () => void;
  /** Gives focus back to where it was before it opened; handed to the sheet
   * replacing it. */
  returnFocus: (() => void) | null;
  /** What's typed in it: the sheet replacing it starts with it. */
  query: string;
}
let openSheet: OpenSheet | null = null;

/**
 * The ⌘K and ⌘P sheets, one finder (docs/ui-structure.md › Finders): open
 * and close, focus given back on close, and the active row id. Opening one
 * closes the other, handing it what was typed; closing the second gives
 * focus back to where it was before the first. Pair with `usePaletteRows`
 * once the rows are known.
 */
export function usePaletteSheet(): PaletteSheet {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string>();
  const self = useRef<OpenSheet>({
    hide: () => setOpen(false),
    returnFocus: null,
    query: '',
  });

  useEffect(
    () => () => {
      if (openSheet === self.current) openSheet = null;
    },
    [],
  );

  const show = () => {
    // An open menu closes first, giving focus back, so the palette returns
    // it to where it was before the menu.
    closeMenu();
    const other = openSheet !== self.current ? openSheet : null;
    self.current.returnFocus = other ? other.returnFocus : holdFocus();
    if (other) {
      other.returnFocus = null;
      other.hide();
    }
    openSheet = self.current;
    setActiveId(undefined);
    setOpen(true);
    return other ? other.query : undefined;
  };
  const track = (query: string) => {
    self.current.query = query;
  };
  const close = () => {
    setOpen(false);
    if (openSheet === self.current) openSheet = null;
    const back = self.current.returnFocus;
    self.current.returnFocus = null;
    back?.();
  };
  return { open, show, track, close, activeId, setActiveId };
}

export interface PaletteRowsOptions<Row> {
  /** ↵ on the active row; the event says which modifiers were held. */
  onEnter: (row: Row, event: KeyboardEvent<HTMLInputElement>) => void;
  /** Runs first; returns true when it handled the key. */
  onKey?: (
    event: KeyboardEvent<HTMLInputElement>,
    active: Row | undefined,
  ) => boolean;
  /**
   * ↑↓ only without modifiers, Ctrl-N / Ctrl-P only without ⌘, ⌥ or ⇧;
   * otherwise any modifiers may be held.
   */
  exactModifiers?: boolean;
}

/**
 * The active row of `rows` (the first when none was picked), kept in view,
 * and the input's keys: ↑↓ and Ctrl-N / Ctrl-P move, ↵ runs `onEnter`,
 * Esc closes, Tab stays in the field.
 */
export function usePaletteRows<Row extends { id: string }>(
  sheet: PaletteSheet,
  rows: Row[],
  { onEnter, onKey, exactModifiers = false }: PaletteRowsOptions<Row>,
) {
  const active = rows.find((row) => row.id === sheet.activeId) ?? rows[0];

  // The keys' row is brought into view; one the pointer lights stays where
  // it is, as in a menu: the list never scrolls under the pointer.
  const byPointer = useRef(false);
  const activeId = active?.id;
  useEffect(() => {
    if (byPointer.current) {
      byPointer.current = false;
      return;
    }
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);
  const hover = (id: string) => {
    // Already lit (the first row, by default): nothing moves, nothing to skip.
    if (id !== active?.id) byPointer.current = true;
    sheet.setActiveId(id);
  };

  const move = (step: 1 | -1) => {
    if (rows.length === 0) return;
    const index = active ? rows.indexOf(active) : -1;
    const next = Math.max(0, Math.min(rows.length - 1, index + step));
    sheet.setActiveId(rows[next].id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (onKey?.(event, active)) return;
    const plain = !event.metaKey && !event.altKey && !event.shiftKey;
    const arrow = !exactModifiers || (plain && !event.ctrlKey);
    const ctrl = event.ctrlKey && (!exactModifiers || plain);
    if ((event.key === 'ArrowDown' && arrow) || (ctrl && event.key === 'n')) {
      event.preventDefault();
      move(1);
    } else if (
      (event.key === 'ArrowUp' && arrow) ||
      (ctrl && event.key === 'p')
    ) {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) onEnter(active, event);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      sheet.close();
    } else if (event.key === 'Tab') {
      event.preventDefault();
    }
  };

  return { active, onKeyDown, hover };
}
