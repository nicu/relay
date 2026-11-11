// Find in page's data sources: content the page may not have in the DOM (a
// virtual list's rows out of sight) says what it holds, so ⌘F counts and
// steps through all of it, and brings a row into the DOM when a match in it
// becomes current. Everything else on the page is searched in the DOM.

/** Something the page draws whose items may not all be in the DOM. */
export interface FindSource {
  /** Where it's drawn: its place among the page's matches, its DOM skipped. */
  element: () => HTMLElement | null;
  /** Its items, in the order they're drawn. */
  keys: () => readonly string[];
  /** The text of the item at `keys()[index]` as it's drawn, from data. */
  textAt: (index: number) => string;
  /** The item's element while it's in the DOM. */
  rowOf: (key: string) => HTMLElement | null;
  /** Scrolls the item into the DOM and into view. */
  reveal: (key: string) => void;
}

/** Marks a source's element, so the DOM search leaves it to the source. */
export const FIND_SOURCE_ATTR = 'data-find-source';

const sources = new Set<FindSource>();
const listeners = new Set<() => void>();

const changed = () => {
  for (const listener of listeners) listener();
};

/** Adds a source; returns its removal. */
export function addFindSource(source: FindSource) {
  sources.add(source);
  changed();
  return () => {
    sources.delete(source);
    changed();
  };
}

/** A source's items changed (rows came or went out of sight). */
export const findSourceChanged = changed;

/**
 * Drawn on a searched page: in a findable region, not inert, not hidden (a
 * page kept mounted under another).
 */
function isSearched(element: HTMLElement) {
  return (
    element.isConnected &&
    !!element.closest('[data-find-region]') &&
    !element.closest('[inert]') &&
    element.checkVisibility({ visibilityProperty: true })
  );
}

/** The window's sources on the page as shown, in the order it draws them. */
export function findSources(): FindSource[] {
  const placed = [...sources].flatMap((source) => {
    const element = source.element();
    return element && isSearched(element) ? [{ source, element }] : [];
  });
  placed.sort((a, b) =>
    a.element.compareDocumentPosition(b.element) &
    Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1,
  );
  return placed.map(({ source }) => source);
}

/** Calls `listener` whenever a source comes, goes or changes. */
export function onFindSourcesChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
