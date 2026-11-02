// Keeps every path inside the linked repository and away from secrets: no
// .git internals, env files, keys, files git ignores, binaries or big files.

import { open, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { git } from './run';

const MAX_FILE_BYTES = 1024 * 1024;

/**
 * File and folder names never read, listed, searched or diffed: env files,
 * keys and keystores, credentials of package managers, clouds, databases
 * and VPNs, secrets files, Terraform state, variables and CLI tokens,
 * PuTTY and GnuPG keyrings, kubeconfigs. A folder's name
 * (`.aws`, `.ssh`, `.gnupg`) refuses everything under it.
 */
const SECRET_NAMES = [
  /^\.env(\..*)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.p8$/i,
  /\.keystore$/i,
  /\.jks$/i,
  /\.kdbx$/i,
  /\.ovpn$/i,
  /^id_rsa/i,
  /^id_ed25519/i,
  /^id_ecdsa/i,
  /^id_dsa/i,
  /\.ppk$/i,
  /\.gpg$/i,
  /^secring\./i,
  /^kubeconfig$/i,
  /^\.npmrc$/i,
  /^\.pypirc$/i,
  /^\.yarnrc\.yml$/i,
  /^\.vault-token$/i,
  /^\.s3cfg$/i,
  /^\.boto$/i,
  /^\.terraformrc$/i,
  /^credentials\.tfrc\.json$/i,
  /^[._]netrc$/i,
  /^\.pgpass$/i,
  /^\.git-credentials$/i,
  /^\.htpasswd$/i,
  /^credentials\.json$/i,
  /^service-account.*\.json$/i,
  /^secrets\.(json|ya?ml)$/i,
  /\.tfvars(\.json)?$/i,
  /\.tfstate(\.backup)?$/i,
  /^\.aws$/i,
  /^\.ssh$/i,
  /^\.gnupg$/i,
];

/** Paths never touched though neither part is a secret name on its own. */
const SECRET_PATHS = [
  /(^|\/)\.docker\/config\.json$/i,
  /(^|\/)\.kube\/config$/i,
  /(^|\/)\.gem\/credentials$/i,
];

// SECRET_PATHSPECS and SECRET_GLOBS say the same as the two lists above;
// change all of them together.

/** The same, as git pathspecs that leave them out of logs and diffs (any case). */
export const SECRET_PATHSPECS = [
  '**/.env',
  '**/.env.*',
  '**/*.pem',
  '**/*.key',
  '**/*.p12',
  '**/*.pfx',
  '**/*.p8',
  '**/*.keystore',
  '**/*.jks',
  '**/*.kdbx',
  '**/*.ovpn',
  '**/id_rsa*',
  '**/id_ed25519*',
  '**/id_ecdsa*',
  '**/id_dsa*',
  '**/*.ppk',
  '**/*.gpg',
  '**/secring.*',
  '**/kubeconfig',
  '**/.npmrc',
  '**/.pypirc',
  '**/.yarnrc.yml',
  '**/.vault-token',
  '**/.s3cfg',
  '**/.boto',
  '**/.terraformrc',
  '**/credentials.tfrc.json',
  '**/.netrc',
  '**/_netrc',
  '**/.pgpass',
  '**/.git-credentials',
  '**/.htpasswd',
  '**/credentials.json',
  '**/service-account*.json',
  '**/secrets.json',
  '**/secrets.yml',
  '**/secrets.yaml',
  '**/*.tfvars',
  '**/*.tfvars.json',
  '**/*.tfstate',
  '**/*.tfstate.backup',
  '**/.aws/**',
  '**/.ssh/**',
  '**/.gnupg/**',
  '**/.docker/config.json',
  '**/.kube/config',
  '**/.gem/credentials',
].map((glob) => `:(exclude,glob,icase)${glob}`);

/** The same, as ripgrep globs; pass each with `--iglob` (any case). */
export const SECRET_GLOBS = [
  '!.git',
  '!.env',
  '!.env.*',
  '!*.pem',
  '!*.key',
  '!*.p12',
  '!*.pfx',
  '!*.p8',
  '!*.keystore',
  '!*.jks',
  '!*.kdbx',
  '!*.ovpn',
  '!id_rsa*',
  '!id_ed25519*',
  '!id_ecdsa*',
  '!id_dsa*',
  '!*.ppk',
  '!*.gpg',
  '!secring.*',
  '!kubeconfig',
  '!.npmrc',
  '!.pypirc',
  '!.yarnrc.yml',
  '!.vault-token',
  '!.s3cfg',
  '!.boto',
  '!.terraformrc',
  '!credentials.tfrc.json',
  '!.netrc',
  '!_netrc',
  '!.pgpass',
  '!.git-credentials',
  '!.htpasswd',
  '!credentials.json',
  '!service-account*.json',
  '!secrets.json',
  '!secrets.yml',
  '!secrets.yaml',
  '!*.tfvars',
  '!*.tfvars.json',
  '!*.tfstate',
  '!*.tfstate.backup',
  '!.aws',
  '!.ssh',
  '!.gnupg',
  '!**/.docker/config.json',
  '!**/.kube/config',
  '!**/.gem/credentials',
];

export function isSecretName(name: string): boolean {
  return SECRET_NAMES.some((pattern) => pattern.test(name));
}

/** Why `rel` (repo-relative, `/`-separated) may not be touched, or null. */
export function refusal(rel: string): string | null {
  const parts = rel.split('/');
  if (parts.includes('..')) return 'is outside the repository';
  if (parts.includes('.git')) return 'is inside .git';
  if (parts.some(isSecretName) || SECRET_PATHS.some((p) => p.test(rel)))
    return 'may hold secrets';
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

/**
 * The model's revision as a commit: a bare blob or tree hash (a file's
 * contents, found by any other way) fails instead of being shown.
 */
export function commitRev(rev: string): string {
  return `${checkRev(rev)}^{commit}`;
}

/** A path from `relPath` as a pathspec that matches only itself: no glob or magic. */
export function literal(rel: string): string {
  return `:(literal)${rel}`;
}

/** Most files git ignores one history output may leave out by name. */
const MAX_IGNORED = 1000;

/**
 * Pathspecs that leave out of a history output every file it touches that
 * git ignores now (untracked and matched by .gitignore): a file committed
 * once and ignored since stays out of `show` and `diff` as it does out of
 * `read_file`. `nameArgs` lists those files (`--name-only -z --no-renames`,
 * with the output's own revisions and pathspecs). Fails closed: an error,
 * when the files can't be listed or checked, or there are too many.
 */
export async function ignoredExcludes(
  root: string,
  nameArgs: string[],
  signal?: AbortSignal,
): Promise<{ ok: true; excludes: string[] } | { ok: false; error: string }> {
  const names = await git(root, nameArgs, signal);
  if (!names.ok) return { ok: false, error: names.stderr.trim() };
  const files = [
    ...new Set(
      names.stdout
        .split('\0')
        .map((name) => name.replace(/^\n+/, ''))
        .filter(Boolean),
    ),
  ];
  if (files.length === 0) return { ok: true, excludes: [] };
  const check = await git(
    root,
    ['check-ignore', '-z', '--stdin'],
    signal,
    `${files.join('\0')}\0`,
  );
  if (check.code === 1) return { ok: true, excludes: [] };
  if (check.code !== 0)
    return {
      ok: false,
      error: `Can't check which files git ignores, so none are shown. ${check.stderr.trim()}`,
    };
  const ignored = check.stdout.split('\0').filter(Boolean);
  if (ignored.length > MAX_IGNORED)
    return {
      ok: false,
      error: `It touches ${ignored.length} files git ignores; pass a path.`,
    };
  return {
    ok: true,
    excludes: ignored.map((file) => `:(exclude,literal)${file}`),
  };
}
