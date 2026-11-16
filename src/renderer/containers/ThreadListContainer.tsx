import { useEffect, useRef, type ReactNode } from 'react';
import {
  matchesBinding,
  THREAD_KEYS,
  viewCommandForKeyPress,
} from '../../shared/keymap';
import { usePlatform } from '../hooks/usePlatform';
import { useTokenPx } from '../hooks/useTokenPx';
import type { MenuPoint } from '../primitives';
import {
  NO_SELECTION,
  VirtualListContainer,
  type VirtualListHandle,
} from './VirtualListContainer';

/** One row of a thread: an entry (it has a menu), or a marker (New, a fold). */
export interface ThreadRow {
  id: string;
  /** Draws it; `focused`: the list's cursor is on it. */
  draw: (focused: boolean) => ReactNode;
  /** An entry's menu, for ⇧F10 and the Menu key on the cursor. */
  menu?: (at?: MenuPoint) => void;
  /** Enter on it (a fold opens). */
  activate?: () => void;
  /** ⌘⌫ on it: the entry's own Delete (an answer's Discard). */
  remove?: () => void;
  /** ⌥R on it: a comment's Reply. */
  reply?: () => void;
  /**
   * Its words as drawn, for find in page: a thread whose rows have them is
   * searched from data, rows out of sight included.
   */
  findText?: () => string;
}

/**
 * A thread of comments or changes (an issue's Comments and Activity, a dry
 * run's What happened) as a virtual list: rows measured as they draw, a
 * cursor but no selection, the entry's menu from the keyboard. `outerScroll`
 * when it sits in a panel or page that scrolls as a whole. `reveal` scrolls
 * a row into view once, when it is there (the event Inbox opened at).
 * `marked`: a row drawn as under the cursor until the list has focus (the
 * comment a search found), when its own cursor shows instead.
 * `followEnd` (a chat): it opens at the end and stays there while the user
 * is, as rows come and grow; `toEndOn` changing (a question just sent)
 * scrolls to the end wherever the view is.
 */
export function ThreadListContainer({
  label,
  rows,
  reveal,
  marked,
  outerScroll,
  followEnd,
  toEndOn,
}: {
  label: string;
  rows: ThreadRow[];
  reveal?: string | null;
  marked?: string | null;
  outerScroll?: boolean;
  followEnd?: boolean;
  toEndOn?: string;
}) {
  const { platform, keymap } = usePlatform();
  const estimate = useTokenPx('--event-intrinsic-h');
  const handle = useRef<VirtualListHandle>(null);
  const revealed = useRef(false);
  useEffect(() => {
    if (revealed.current || !reveal) return;
    const index = rows.findIndex((row) => row.id === reveal);
    if (index < 0 || !handle.current) return;
    revealed.current = true;
    handle.current.reveal(index);
  });
  const findable = rows.some((row) => row.findText);
  const endOn = useRef(toEndOn);
  useEffect(() => {
    if (endOn.current === toEndOn) return;
    endOn.current = toEndOn;
    handle.current?.scrollToEnd();
  });

  return (
    <VirtualListContainer<ThreadRow>
      items={rows}
      getKey={(row) => row.id}
      findText={findable ? (row) => row.findText?.() ?? '' : undefined}
      estimateSize={() => estimate}
      measure
      outerScroll={outerScroll}
      followEnd={followEnd}
      // The cursor moves over entries and folds; nothing is ever selected,
      // so Esc stays with the panel.
      isSelectable={(row) => !!row.menu || !!row.activate}
      skipUnselectable
      multiple={false}
      selection={NO_SELECTION}
      onSelectionChange={() => undefined}
      onActivate={(keys) =>
        rows.find((row) => row.id === keys[0])?.activate?.()
      }
      onItemContextMenu={(row, at) => row.menu?.(at)}
      // ⌘⌫ in the thread is about its entries: the one under the cursor,
      // or nothing; never the page's own ⌘⌫ (a whole chat, a rule).
      onKeyDown={(event, navigation) => {
        const row = rows.find((r) => r.id === navigation.focusedKey);
        if (viewCommandForKeyPress(event, platform, THREAD_KEYS, keymap)) {
          if (!row?.reply) return false;
          event.preventDefault();
          row.reply();
          return true;
        }
        if (!matchesBinding('Mod+Backspace', event, platform)) return false;
        event.preventDefault();
        row?.remove?.();
        return true;
      }}
      label={label}
      handleRef={handle}
      renderItem={(row, state) =>
        row.draw(state.focused || (!state.active && row.id === marked))
      }
    />
  );
}
