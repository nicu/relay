/// <reference types="vite/client" />

// Lucide's icons (lucide.dev), by name, for `Icon` (docs/ui-structure.md ›
// Icons): what a plugin names (`lucide:file-down`). Each icon is its own
// chunk of the bundle, loaded the first time it's drawn, so the ~1,900 of
// them cost nothing until used and nothing is ever fetched from outside.

/** An icon's SVG elements: `[tag, attributes]`, drawn on a 24px grid. */
export type LucideNode = [string, Record<string, string | number>][];

/** An icon name of Lucide's, as `Icon` takes it. */
export type LucideIconName = `lucide:${string}`;

export const isLucideName = (name: string): name is LucideIconName =>
  name.startsWith('lucide:');

const LOADERS = import.meta.glob<LucideNode>(
  '../../../node_modules/lucide/dist/esm/icons/*.mjs',
  { import: 'default' },
);

/** Each icon's loader by its name (`file-down`). */
const BY_NAME = new Map(
  Object.entries(LOADERS).map(([file, load]) => [
    file.slice(file.lastIndexOf('/') + 1, -'.mjs'.length),
    load,
  ]),
);

/** Loaded ones; null for a name Lucide doesn't have. */
const loaded = new Map<string, LucideNode | null>();

/** The icon if it's loaded already (null: no such icon; undefined: not yet). */
export function lucideNow(name: LucideIconName): LucideNode | null | undefined {
  return loaded.get(name.slice('lucide:'.length));
}

/** Loads the icon once; null when Lucide has none of that name. */
export async function loadLucide(
  name: LucideIconName,
): Promise<LucideNode | null> {
  const bare = name.slice('lucide:'.length);
  if (loaded.has(bare)) return loaded.get(bare) ?? null;
  const load = BY_NAME.get(bare);
  const node = load ? await load() : null;
  loaded.set(bare, node);
  return node;
}
