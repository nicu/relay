import { useSyncExternalStore } from 'react';

// Sizes follow the density and font-size preferences, which AppContainer sets
// as attributes on <html>; the theme never changes a size.
const SCALE_ATTRIBUTES = ['data-density', 'data-font-size'];

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: SCALE_ATTRIBUTES,
  });
  return () => observer.disconnect();
}

function scaleKey() {
  const { density = '', fontSize = '' } = document.documentElement.dataset;
  return `${density}|${fontSize}`;
}

const cache = new Map<string, number>();
const PLAIN_PX = /^-?\d*\.?\d+px$/;

/** Resolves a token to px; calc()/round() tokens go through a probe element. */
function resolve(name: string): number {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  if (PLAIN_PX.test(raw)) return parseFloat(raw);
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name})`;
  document.documentElement.append(probe);
  const px = parseFloat(getComputedStyle(probe).width);
  probe.remove();
  if (Number.isNaN(px)) throw new Error(`Token ${name} is not a px size.`);
  return px;
}

/**
 * A size token from tokens.css as a number of px, for code that has to do
 * arithmetic with it (virtual list row heights). Re-reads when the density or
 * font size changes, so fixed-height rows keep matching their CSS.
 */
export function useTokenPx(name: `--${string}`): number {
  const scale = useSyncExternalStore(subscribe, scaleKey);
  const id = `${scale}${name}`;
  let px = cache.get(id);
  if (px === undefined) {
    px = resolve(name);
    cache.set(id, px);
  }
  return px;
}
