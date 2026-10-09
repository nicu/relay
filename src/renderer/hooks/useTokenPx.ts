import { useState } from 'react';

/**
 * A size token from tokens.css as a number of px, for code that has to do
 * arithmetic with it (virtual list row heights). Sizes do not change with the
 * theme, so it is read once.
 */
export function useTokenPx(name: `--${string}`): number {
  const [value] = useState(() => {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(
      name,
    );
    const px = parseFloat(raw);
    if (Number.isNaN(px)) throw new Error(`Token ${name} is not a px size.`);
    return px;
  });
  return value;
}
