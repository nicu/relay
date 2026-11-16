import { findAll } from '../../shared/find-text';

// The text a region shows, searched as one string though it spans many text
// nodes, and each match as a DOM `Range`: what find in page (⌘F) and a
// search result's highlights paint with CSS highlights, never changing the
// DOM React owns.

/** Text nobody reads as the page's: the find bar, code, form values. */
export const SKIP_IN_ROW =
  '[data-find-skip], script, style, textarea, input, select, [inert]';

/** One region's text, joined, with where each text node starts in it. */
interface Joined {
  text: string;
  nodes: Text[];
  starts: number[];
}

function joinText(root: Element, skip: string): Joined {
  const shown = new Map<Element, boolean>();
  const isShown = (el: Element) => {
    let value = shown.get(el);
    if (value === undefined) {
      value =
        !el.closest(skip) && el.checkVisibility({ visibilityProperty: true });
      shown.set(el, value);
    }
    return value;
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.nodeValue && node.parentElement && isShown(node.parentElement)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT,
  });
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text);
    starts.push(text.length);
    text += node.nodeValue;
  }
  return { text, nodes, starts };
}

/** The text node and offset at `at` in the joined text. */
function pointAt(joined: Joined, at: number, end: boolean): [Text, number] {
  let lo = 0;
  let hi = joined.starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    // A match's end sits at the end of the node before, not the start of
    // the next, so it never spans an empty edge.
    const start = joined.starts[mid];
    if (end ? start < at : start <= at) lo = mid;
    else hi = mid - 1;
  }
  return [joined.nodes[lo], at - joined.starts[lo]];
}

/** Every match of `query` in `root`'s shown text, less what `skip` matches. */
export function searchIn(root: Element, query: string, skip: string): Range[] {
  const ranges: Range[] = [];
  const joined = joinText(root, skip);
  for (const start of findAll(joined.text, query)) {
    const range = document.createRange();
    range.setStart(...pointAt(joined, start, false));
    range.setEnd(...pointAt(joined, start + query.length, true));
    ranges.push(range);
  }
  return ranges;
}
