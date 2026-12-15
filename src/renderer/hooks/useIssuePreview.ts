import { hoverDelay } from '../view-models/tooltip';
import { createLocalStore, useLocalStore } from './localStore';

/** The issue key (in text, a row, an epic's chip) the pointer rests on, and where it is. */
export interface IssuePreviewTarget {
  key: string;
  element: Element;
}

/** How long the pointer rests on a key before its preview shows. */
const SHOW_AFTER_MS = 450;
/** How long it waits after the pointer leaves, so it can move onto the preview. */
const HIDE_AFTER_MS = 150;

const shown = createLocalStore<IssuePreviewTarget | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
/** When the last preview went: the next shows at once just after (`hoverDelay`). */
let hiddenAt: number | undefined;

const hide = () => {
  if (shown.get()) hiddenAt = performance.now();
  shown.set(null);
};

const later = (ms: number, then: () => void) => {
  clearTimeout(timer);
  timer = setTimeout(then, ms);
};

/**
 * The pointer on an issue key (`element`), or off it (null): its preview
 * shows after a rest, at once while moving from one to the next as
 * tooltips do, and hides a moment after it leaves.
 */
export function previewIssue(key: string, element: Element | null) {
  if (!element) {
    later(HIDE_AFTER_MS, hide);
    return;
  }
  const now = shown.get();
  if (now?.key === key && now.element === element) {
    clearTimeout(timer);
    return;
  }
  const delay = now
    ? 0
    : hoverDelay(performance.now(), hiddenAt, SHOW_AFTER_MS);
  later(delay, () => shown.set({ key, element }));
}

/** The pointer on the preview itself: it stays; off it, it goes. */
export const holdPreview = () => clearTimeout(timer);
export const releasePreview = () => later(HIDE_AFTER_MS, hide);
/** Gone now: a click, a key, the window losing focus. */
export function closePreview() {
  clearTimeout(timer);
  hide();
}

/** The issue previewed in this window, if any. */
export const useIssuePreview = () => useLocalStore(shown);
