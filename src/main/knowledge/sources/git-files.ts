// Which files of a repository Product knowledge reads
// (docs/plans/product-knowledge.md §3): its Markdown docs, for search.
// Code itself isn't read: what an issue changed comes from its commits'
// files, and whether a file is still there from HEAD's tree (`git.tree`).
//
// - `readsFile(path)`: whether knowledge reads the text of the file at `path`.
// - `isBinary(bytes)`: whether a blob is binary (a NUL early on, as git decides).
// - `MAX_FILE_BYTES`: the size cap; a larger file isn't read.

export const MAX_FILE_BYTES = 256 * 1024;

const EXTENSIONS = new Set(['md', 'mdx', 'markdown']);

/** Folders of dependencies, build output, caches and generated files. */
const EXCLUDED_FOLDERS = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  'bin',
  'obj',
  'vendor',
  '.git',
  'generated',
  '__generated__',
  'coverage',
  '.next',
  '.nuxt',
  '.turbo',
  '.svelte-kit',
  '.vite',
  '.cache',
]);

/** Whether a path is in a folder of dependencies or build output. */
export const isExcluded = (path: string) =>
  path
    .toLowerCase()
    .split('/')
    .slice(0, -1)
    .some((folder) => EXCLUDED_FOLDERS.has(folder));

/** Whether knowledge reads the text of the file at `path`: a doc outside dependencies. */
export function readsFile(path: string): boolean {
  if (isExcluded(path)) return false;
  const name = path.toLowerCase().split('/').pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 && EXTENSIONS.has(name.slice(dot + 1));
}

/** Git's own test: a NUL in the first 8000 bytes. */
export function isBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, 8000).includes(0);
}
