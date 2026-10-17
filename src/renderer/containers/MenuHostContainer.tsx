import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { bindingKeys, fromAccelerator } from '../../shared/keymap';
import { matchIn } from '../../shared/text-match';
import { type MenuRequest, useMenuRequest } from '../hooks/menuHost';
import type { MenuEntry } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import {
  MenuEmpty,
  MenuSurface,
  PaletteHeading,
  PaletteItem,
  PaletteSeparator,
} from '../primitives';

/** A menu's `find` runs once typing pauses this long. */
const FIND_DELAY = 150;
/** How far Page Up / Page Down move. */
const PAGE = 8;
/** Typed letters jump together while they come this close together. */
const TYPE_AHEAD_MS = 600;

type Item = Extract<MenuEntry, { run: () => void }>;
const isItem = (entry: MenuEntry): entry is Item => 'run' in entry;
const enabled = (entry: MenuEntry) => isItem(entry) && entry.enabled !== false;

/**
 * The window's menus (`useContextMenu`, `useMenuButton`): the one open, in
 * the top layer. Mount once per window.
 */
export function MenuHostContainer() {
  const request = useMenuRequest();
  return request ? <MenuContainer key={request.id} request={request} /> : null;
}

/**
 * One open menu: its rows drawn as the palette's, the keyboard's (↑ ↓, Home,
 * End, Page Up/Down, ↵ or Space to run, Esc or Tab to close, letters to jump
 * to a row, or to filter it when it has a field), and the pointer's. The
 * chosen entry runs after it closes and focus is back where it was.
 */
function MenuContainer({ request }: { request: MenuRequest }) {
  const { platform } = usePlatform();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const searching = request.options.search !== undefined;
  const needle = query.trim().toLowerCase();

  // What's typed finds rows (`find`, once typing pauses), or filters the
  // entries to those whose label matches: no headers then.
  const find = request.options.find;
  const [found, setFound] = useState<{ query: string; entries: MenuEntry[] }>();
  useEffect(() => {
    if (!find || !needle) return;
    let current = true;
    const timer = setTimeout(() => {
      find(needle)
        .then((entries) => {
          if (current) setFound({ query: needle, entries });
        })
        .catch(() => {
          if (current) setFound({ query: needle, entries: [] });
        });
    }, FIND_DELAY);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [find, needle]);
  const entries = !needle
    ? request.entries
    : find
      ? found?.query === needle
        ? found.entries
        : (found?.entries ?? [])
      : request.entries.filter(
          (entry) =>
            isItem(entry) && entry.label.toLowerCase().includes(needle),
        );
  const first = entries.findIndex(enabled);
  const [active, setActive] = useState(first);
  const at = enabled(entries[active] ?? { separator: true }) ? active : first;

  // Focus moves in (the field, or the list); the host gives it back.
  useLayoutEffect(() => {
    if (!searching) listRef.current?.focus({ preventScroll: true });
  }, [searching]);
  const close = (chosen?: () => void) => request.close(chosen);

  useEffect(() => {
    document
      .getElementById(`${listId}-${at}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [listId, at]);

  // The next row that can run that way; none past the ends (no wrapping).
  const step = (from: number, by: number) => {
    for (
      let index = from + by;
      index >= 0 && index < entries.length;
      index += by
    )
      if (enabled(entries[index])) return index;
    return from;
  };
  const edge = (from: 'start' | 'end') => {
    const order = entries.map((_, index) => index);
    if (from === 'end') order.reverse();
    return order.find((index) => enabled(entries[index])) ?? -1;
  };
  const run = (index: number) => {
    const entry = entries[index];
    if (entry && isItem(entry) && entry.enabled !== false) close(entry.run);
  };

  const typed = useRef({ text: '', at: 0 });
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      handled();
      setActive(step(at, key === 'ArrowDown' ? 1 : -1));
    } else if (key === 'Home' || key === 'End') {
      handled();
      setActive(edge(key === 'Home' ? 'start' : 'end'));
    } else if (key === 'PageDown' || key === 'PageUp') {
      handled();
      let index = at;
      for (let n = 0; n < PAGE; n++)
        index = step(index, key === 'PageDown' ? 1 : -1);
      setActive(index);
    } else if (key === 'Enter' || (key === ' ' && !searching)) {
      handled();
      run(at);
    } else if (key === 'Escape' || key === 'Tab') {
      handled();
      close();
    } else if (
      !searching &&
      key.length === 1 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      // Letters jump to the next row starting with what's typed.
      handled();
      const now = Date.now();
      const text =
        now - typed.current.at < TYPE_AHEAD_MS
          ? typed.current.text + key.toLowerCase()
          : key.toLowerCase();
      typed.current = { text, at: now };
      const order = entries.map(
        (_, index) => (at + 1 + index) % entries.length,
      );
      const found = order.find((index) => {
        const entry = entries[index];
        return (
          enabled(entry) &&
          isItem(entry) &&
          entry.label.toLowerCase().startsWith(text)
        );
      });
      if (found !== undefined) setActive(found);
    }
  };

  const label =
    request.options.label ??
    request.entries.find(
      (entry): entry is { header: string } => 'header' in entry,
    )?.header ??
    'Menu';
  const checks = request.entries.some(
    (entry) => isItem(entry) && entry.checked !== undefined,
  );

  return (
    <MenuSurface
      anchor={request.anchor}
      label={label}
      search={
        searching
          ? {
              value: query,
              placeholder: request.options.search ?? '',
              onChange: (value) => {
                setQuery(value);
                setActive(0);
              },
            }
          : undefined
      }
      listId={listId}
      activeId={at >= 0 ? `${listId}-${at}` : undefined}
      listRef={listRef}
      onKeyDown={onKeyDown}
      onDismiss={() => close()}
    >
      {entries.length === 0 && (
        <MenuEmpty>
          {find && found?.query !== needle ? 'Searching…' : 'Nothing matches.'}
        </MenuEmpty>
      )}
      {entries.map((entry, index) => {
        if ('separator' in entry)
          return index > 0 && index < entries.length - 1 ? (
            <PaletteSeparator key={index} />
          ) : null;
        if ('header' in entry)
          return (
            <PaletteHeading key={index} menu>
              {entry.header}
            </PaletteHeading>
          );
        return (
          <PaletteItem
            key={index}
            id={`${listId}-${index}`}
            menu
            checked={checks ? !!entry.checked : undefined}
            disabled={entry.enabled === false}
            lead={entry.lead}
            issueKey={entry.issueKey}
            keyLead={entry.keyLead}
            label={entry.label}
            match={needle ? matchIn(entry.label, needle) : undefined}
            meta={entry.meta}
            keys={
              entry.accelerator
                ? bindingKeys(fromAccelerator(entry.accelerator), platform)
                : []
            }
            active={index === at}
            onPointerMove={() => {
              if (index !== at && entry.enabled !== false) setActive(index);
            }}
            onSelect={() => run(index)}
          />
        );
      })}
    </MenuSurface>
  );
}
