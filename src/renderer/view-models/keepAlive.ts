// Which tabs stay mounted, hidden, besides the shown one (preference
// `tabsKeptAlive`): the most recently shown, newest first.

/** The tabs to keep mounted: the shown one and the latest others, up to `kept`. */
export function keptTabs(
  shown: string,
  recent: readonly string[],
  kept: number,
): string[] {
  const others = recent.filter((id) => id !== shown);
  return [shown, ...others].slice(0, Math.max(1, kept));
}
