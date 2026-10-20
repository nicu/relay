// Keeps every path inside the linked repository and away from secrets: no
// .git internals, env files, keys, files git ignores, binaries or big files.

import { open, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { git } from './run';

const MAX_FILE_BYTES = 1024 * 1024;

/** File names never read, listed, searched or diffed. */
const SECRET_NAMES = [
  /^\.env(\..*)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /^id_rsa/i,
  /^id_ed25519/i,
  /^id_ecdsa/i,
];

/** The same, as git pathspecs that leave them out of logs and diffs (any case). */
export const SECRET_PATHSPECS = [
  ':(exclude,glob,icase)**/.env',
  ':(exclude,glob,icase)**/.env.*',
  ':(exclude,glob,icase)**/*.pem',
  ':(exclude,glob,icase)**/*.key',
  ':(exclude,glob,icase)**/*.p12',
  ':(exclude,glob,icase)**/*.pfx',
  ':(exclude,glob,icase)**/id_rsa*',
  ':(exclude,glob,icase)**/id_ed25519*',
  ':(exclude,glob,icase)**/id_ecdsa*',
];

/** The same, as ripgrep globs; pass each with `--iglob` (any case). */
export const SECRET_GLOBS = [
  '!.git',
  '!.env',
  '!.env.*',
  '!*.pem',
  '!*.key',
  '!*.p12',
  '!*.pfx',
  '!id_rsa*',
  '!id_ed25519*',
  '!id_ecdsa*',
];

export function isSecretName(name: string): boolean {
  return SECRET_NAMES.some((pattern) => pattern.test(name));
}

/** Why `rel` (repo-relative, `/`-separated) may not be touched, or null. */
export function refusal(rel: string): string | null {
  const parts = rel.split('/');
  if (parts.includes('..')) return 'is outside the repository';
  if (parts.includes('.git')) return 'is inside .git';
  if (parts.some(isSecretName)) return 'may hold secrets';
  return null;
}

const realRepos = new Map<string, Promise<string>>();

/** The repository's real path (symlinks resolved), cached. */
export function realRepo(repo: string): Promise<string> {
  let real = realRepos.get(repo);
  if (!real) {
    real = realpath(repo);
    realRepos.set(repo, real);
    real.catch(() => realRepos.delete(repo));
  }
  return real;
}

const toPosix = (p: string) => p.split(path.sep).join('/');

/**
 * `p` as a repo-relative path, without touching the disk: for git paths that
 * may no longer exist. Throws a message for the model when refused.
 */
export function relPath(root: string, p: string): string {
  const abs = path.resolve(root, p || '.');
  const rel = toPosix(path.relative(root, abs));
  if (rel.startsWith('..') || path.isAbsolute(rel))
    throw new Error(`${p} is outside the repository.`);
  const why = refusal(rel);
  if (why) throw new Error(`${p} ${why}.`);
  return rel || '.';
}

/**
 * Whether git ignores `rel`. Fails closed: when git can't say (missing, not
 * a repository, an error), the path is refused like an ignored one.
 */
async function ignored(root: string, rel: string): Promise<boolean> {
  if (rel === '.') return false;
  const result = await git(root, ['check-ignore', '-q', '--', rel]);
  if (result.code === 0) return true;
  if (result.code === 1) return false;
  throw new Error(
    `Can't check whether ${rel} is ignored by git, so it isn't read.`,
  );
}

export interface Resolved {
  root: string;
  /** Absolute real path. */
  abs: string;
  /** Repo-relative, `/`-separated; `.` for the root. */
  rel: string;
}

/**
 * Resolves `p` through symlinks and checks it stays in the repository and is
 * not a secret or ignored. Throws a message for the model when refused.
 */
export async function resolveInRepo(
  repo: string,
  p: string,
): Promise<Resolved> {
  const root = await realRepo(repo);
  relPath(root, p);
  let abs: string;
  try {
    abs = await realpath(path.resolve(root, p || '.'));
  } catch {
    throw new Error(`${p} does not exist.`);
  }
  const rel = relPath(root, abs);
  if (await ignored(root, rel)) throw new Error(`${p} is ignored by git.`);
  return { root, abs, rel };
}

/** Reads a text file the model may see: not too big, not binary. */
export async function readText(file: Resolved): Promise<string> {
  const info = await stat(file.abs);
  if (!info.isFile()) throw new Error(`${file.rel} is not a file.`);
  if (info.size > MAX_FILE_BYTES)
    throw new Error(
      `${file.rel} is ${Math.round(info.size / 1024)} KB, over the 1 MB limit. Use search instead.`,
    );
  const handle = await open(file.abs, 'r');
  try {
    const bytes = await handle.readFile();
    if (bytes.subarray(0, 8000).includes(0))
      throw new Error(`${file.rel} is binary.`);
    return bytes.toString('utf8');
  } finally {
    await handle.close();
  }
}

/** A git revision the model may name: no options, no `rev:path` blobs. */
export function checkRev(rev: string): string {
  if (!/^[\w./~^@{}-]+$/.test(rev) || rev.startsWith('-'))
    throw new Error(`${rev} is not a revision.`);
  return rev;
}
