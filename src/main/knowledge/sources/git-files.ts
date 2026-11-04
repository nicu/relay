// Which files of a repository Product knowledge reads
// (docs/plans/product-knowledge.md §4.4): code, config, docs and email
// templates, never dependencies, build output, lockfiles or binaries.
//
// - `readsFile(path)`: whether knowledge reads the file at `path`.
// - `isBinary(bytes)`: whether a blob is binary (a NUL early on, as git decides).
// - `MAX_FILE_BYTES`: the size cap; a larger file isn't read.

export const MAX_FILE_BYTES = 256 * 1024;

const EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'cs',
  'json',
  'yaml',
  'yml',
  'toml',
  'md',
  'mdx',
]);

/** Read only under a path that names templates or mail. */
const TEMPLATE_EXTENSIONS = new Set([
  'hbs',
  'handlebars',
  'mjml',
  'liquid',
  'cshtml',
  'razor',
  'html',
]);
const TEMPLATE_PATH = /template|mail/;

/** Folders of dependencies, build output, caches and generated code. */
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

const LOCKFILES = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lock',
  'packages.lock.json',
  'composer.lock',
  'cargo.lock',
  'gemfile.lock',
  'poetry.lock',
]);

/** Minified and generated files, by name. */
const GENERATED_NAME = /\.min\.|\.generated\.|\.g\.cs$|\.designer\.cs$/;

export function readsFile(path: string): boolean {
  const lower = path.toLowerCase();
  const parts = lower.split('/');
  const name = parts[parts.length - 1];
  if (parts.slice(0, -1).some((folder) => EXCLUDED_FOLDERS.has(folder)))
    return false;
  if (LOCKFILES.has(name) || GENERATED_NAME.test(name)) return false;
  if (name === '.env' || name.startsWith('.env.')) return true;
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  const extension = name.slice(dot + 1);
  if (EXTENSIONS.has(extension)) return true;
  return TEMPLATE_EXTENSIONS.has(extension) && TEMPLATE_PATH.test(lower);
}

/** Git's own test: a NUL in the first 8000 bytes. */
export function isBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, 8000).includes(0);
}
