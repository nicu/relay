// Searches the repository's text with ripgrep, which skips what git ignores.

import path from 'node:path';
import { refusal, resolveInRepo, SECRET_GLOBS } from './confine';
import { run } from './run';

const MAX_RESULTS = 80;
const MAX_PER_FILE = 10;

let rg: Promise<string> | undefined;

/**
 * The bundled ripgrep binary. Loaded on first use, so a missing platform
 * package only fails search. Inside a packaged app it runs from the unpacked
 * copy, since a binary can't run from the asar archive.
 */
function rgPath(): Promise<string> {
  rg ??= import('@vscode/ripgrep').then(({ rgPath }) =>
    rgPath.replace(/\bapp\.asar\b(?!\.unpacked)/, 'app.asar.unpacked'),
  );
  rg.catch(() => (rg = undefined));
  return rg;
}

/**
 * Whether repo-relative `file` matches the model's `glob`: a glob without a
 * `/` matches the file's name anywhere (`*.ts`), one with it the whole path
 * (`src/**`).
 */
function matches(file: string, glob: string): boolean {
  const pattern = glob.replace(/^\.\//, '');
  const subject = pattern.includes('/') ? file : path.posix.basename(file);
  return path.posix.matchesGlob(subject, pattern);
}

/**
 * Lines matching `pattern` (a regex; smart case) as `file:line:text`. The
 * model's `glob` never reaches ripgrep (a later glob there would override the
 * secret and .gitignore exclusions): results are filtered by it here, and
 * every file shown passes the same checks as read_file.
 */
export async function search(
  root: string,
  pattern: string,
  glob: string | undefined,
  signal?: AbortSignal,
): Promise<string> {
  const args = [
    '--line-number',
    '--no-heading',
    '--null',
    '--color=never',
    '--smart-case',
    '--max-columns=240',
    '--max-columns-preview',
    `--max-count=${MAX_PER_FILE}`,
    '--max-filesize=1M',
    // Last, so nothing before them can bring a secret back.
    ...SECRET_GLOBS.flatMap((g) => ['--iglob', g]),
    '--regexp',
    pattern,
    '--',
    '.',
  ];
  const result = await run(await rgPath(), args, root, signal);
  // 1: no match; 2: an error (a bad pattern), possibly with some matches.
  if (result.code === 1) return `No matches for ${pattern}.`;
  if (!result.ok && !result.stdout)
    return `Search failed: ${result.stderr.trim() || 'ripgrep did not run'}`;

  const candidates = result.stdout
    .split('\n')
    .map((line) => {
      const cut = line.indexOf('\0');
      if (cut < 0) return null;
      const file = line.slice(0, cut).replace(/^\.\//, '');
      return { file, rest: line.slice(cut + 1) };
    })
    .filter(
      (hit): hit is { file: string; rest: string } =>
        hit != null &&
        refusal(hit.file) == null &&
        (!glob || matches(hit.file, glob)),
    );
  if (candidates.length === 0)
    return `No matches for ${pattern}${glob ? ` in ${glob}` : ''}.`;

  // Each file shown is checked like read_file (in the repo, not ignored).
  const allowed = new Map<string, Promise<boolean>>();
  const allow = (file: string) => {
    let ok = allowed.get(file);
    if (!ok) {
      ok = resolveInRepo(root, file).then(
        () => true,
        () => false,
      );
      allowed.set(file, ok);
    }
    return ok;
  };
  const shown: string[] = [];
  let index = 0;
  for (; index < candidates.length && shown.length < MAX_RESULTS; index++) {
    const { file, rest } = candidates[index];
    if (await allow(file)) shown.push(`${file}:${rest}`);
  }
  if (shown.length === 0)
    return `No matches for ${pattern}${glob ? ` in ${glob}` : ''}.`;
  const more = candidates.length - index;
  return more > 0
    ? `${shown.join('\n')}\n[about ${more} more matches; narrow the pattern or add a glob]`
    : shown.join('\n');
}
