import { useEffect, type RefObject } from 'react';
import { searchIn, SKIP_IN_ROW } from '../lib/findText';

/** The highlight's name, styled as find in page's matches (base.css). */
const NAME = 'search-match';
/** Batches a burst of changes (a list drawing rows) into one search. */
const RESEARCH_MS = 80;

/**
 * Marks `words` wherever `root` shows them, as find in page marks its
 * matches (a CSS highlight, the DOM untouched), again as its text changes
 * (a thread drawing rows as it scrolls). A search result's issue in the side
 * panel shows what was found in it this way.
 */
export function useTextHighlight(
  root: RefObject<HTMLElement | null>,
  words: readonly string[] | undefined,
) {
  const key = words?.join('\u0000') ?? '';
  useEffect(() => {
    const element = root.current;
    const needles = key ? key.split('\u0000') : [];
    if (!element || needles.length === 0) return;
    const paint = () =>
      CSS.highlights.set(
        NAME,
        new Highlight(
          ...needles.flatMap((word) => searchIn(element, word, SKIP_IN_ROW)),
        ),
      );
    paint();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(paint, RESEARCH_MS);
    });
    observer.observe(element, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      CSS.highlights.delete(NAME);
    };
  }, [root, key]);
}
