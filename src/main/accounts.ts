// Per-account storage (docs/data-layer.md › Accounts): each Jira account
// keeps its own folder (database, attachment images), so signing out deletes
// nothing and signing back in finds everything as it was. `accounts.json` in
// userData is the registry: which folder is whose, what the switcher shows
// of each account without opening it, and which one is open
// (docs/plans/multi-account.md › The registry).

import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { CACHE_FILE } from './db/database';
import { BEFORE_SPLIT_FILE } from './db/split';
import { isEqual } from '../shared/equal';

const FILE = 'accounts.json';
export const DB_FILE = 'relay.db';
/**
 * Creates a data folder readable by this user only (issues, comments and
 * attachments are in it), and tightens one made before that.
 */
function makePrivateDir(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform === 'win32') return;
  try {
    chmodSync(dir, 0o700);
  } catch {
    // Not ours to change (a shared or read-only folder): left as it is.
  }
}

/** A folder's database file. */
const dbIn = (dir: string) => path.join(dir, DB_FILE);

/** Who owns stored Jira data: the site and the account on it. */
export const ownerKey = (siteUrl: string, accountId: string) =>
  `${siteUrl} ${accountId}`;

/**
 * An OAuth sign-in's grant: what one approval in the browser reaches. Its
 * refresh token rotates, so the accounts it signed in share one. Each sign-in
 * is a grant of its own, even for the same Atlassian user: Atlassian's
 * approval names the site it is for, so a later sign-in's token may not reach
 * the sites of an earlier one, and must never replace its token.
 */
export const newOAuthGrant = (accountId: string) =>
  `oauth:${accountId}:${randomUUID()}`;

/**
 * The grant builds before one-per-sign-in gave an account: its user's id.
 * Only read, for accounts signed in before (whoever signed in last on it
 * holds its token).
 */
export const legacyOAuthGrant = (accountId: string) => `oauth:${accountId}`;

/** One account, as the registry keeps it. */
export interface AccountEntry {
  /** `ownerKey(site url, account id)`. */
  key: string;
  /** Its folder's name: URL-safe and unique, for links that name it. */
  slug: string;
  /** Its folder, relative to userData ('.' is userData itself). */
  dir: string;
  /** What the switcher shows; known once it has signed in with this build. */
  site?: { name: string; url: string };
  email?: string;
  /** Whether its credentials are stored; its data stays either way. */
  signedIn: boolean;
  /** Its OAuth grant (`newOAuthGrant`); none for an API token. */
  grant?: string;
}

interface RegistryFile {
  version: 2;
  accounts: AccountEntry[];
  /** The account opened at launch; null until one is known. */
  lastShown: string | null;
  // What builds before version 2 read, kept beside it so one of them still
  // opens the same folder.
  current: string | null;
  dirs: Record<string, string>;
}

/** What `accounts.json` held before version 2. */
interface LegacyFile {
  current?: unknown;
  dirs?: unknown;
}

// A folder's name from the owner: readable, and nothing that escapes it.
export const slugFor = (owner: string) =>
  owner
    .replace(/^https?:\/\//, '')
    .replace(/[^\w.-]+/g, '_')
    .replace(/\.{2,}/g, '_');
const folderFor = (owner: string) => path.join('accounts', slugFor(owner));

/**
 * The registry from whatever `accounts.json` held: version 2 as it is, an
 * earlier one (`current`, `dirs`) with each folder an account. Only the
 * open one may still have its credentials (each connect replaced the one
 * stored token), so the others start signed out; whether the open one is
 * signed in is for its connection to say.
 */
export function readRegistry(raw: unknown): RegistryFile {
  const read = (raw && typeof raw === 'object' ? raw : {}) as Partial<
    RegistryFile & LegacyFile
  >;
  if (read.version === 2 && Array.isArray(read.accounts)) {
    const accounts = read.accounts.filter(
      (entry): entry is AccountEntry =>
        !!entry &&
        typeof entry.key === 'string' &&
        typeof entry.dir === 'string',
    );
    const lastShown =
      typeof read.lastShown === 'string' &&
      accounts.some((entry) => entry.key === read.lastShown)
        ? read.lastShown
        : null;
    return withLegacy({
      version: 2,
      accounts: accounts.map((entry) => ({
        ...entry,
        slug: entry.slug || slugFor(entry.key),
        signedIn: entry.signedIn === true,
      })),
      lastShown,
    });
  }
  const current = typeof read.current === 'string' ? read.current : null;
  const dirs =
    read.dirs && typeof read.dirs === 'object'
      ? Object.entries(read.dirs as Record<string, unknown>).filter(
          (pair): pair is [string, string] => typeof pair[1] === 'string',
        )
      : [];
  const accounts = dirs.map(([key, dir]) => ({
    key,
    slug: slugFor(key),
    dir,
    signedIn: key === current,
  }));
  if (current && !accounts.some((entry) => entry.key === current)) {
    accounts.push({
      key: current,
      slug: slugFor(current),
      dir: folderFor(current),
      signedIn: true,
    });
  }
  return withLegacy({ version: 2, accounts, lastShown: current });
}

const withLegacy = (
  registry: Omit<RegistryFile, 'current' | 'dirs'>,
): RegistryFile => ({
  ...registry,
  current: registry.lastShown,
  dirs: Object.fromEntries(
    registry.accounts.map((entry) => [entry.key, entry.dir]),
  ),
});

export interface Accounts {
  /** The open account's folder: its database and attachment images. */
  readonly dataDir: string;
  readonly dbFile: string;
  /** The open account's key; null for a folder nobody owns yet. */
  shown(): string | null;
  /**
   * Makes `owner`'s folder the open one, now and at the next launch; null:
   * a folder nobody owns, for an account being added. The caller closes
   * the open account first and opens this one after.
   */
  show(owner: string | null): void;
  /** Calls `listener` after every change to the registry. */
  onChange(listener: () => void): () => void;
  /** Every account the registry knows, in the order they were added. */
  list(): AccountEntry[];
  /** Records that the open folder is `owner`'s, if no one owns it yet. */
  claim(owner: string): void;
  /**
   * What the switcher shows of an account, and whether it's signed in.
   * Only for an account the registry knows.
   */
  describe(
    owner: string,
    details: Partial<Pick<AccountEntry, 'site' | 'email' | 'signedIn'>> & {
      grant?: string | null;
    },
  ): void;
  /**
   * Where `owner`'s data lives. `here`: it's the open folder (claimed if
   * nobody owned it), so the app carries on; otherwise the folder to open
   * next launch, created if new.
   */
  prepare(owner: string): { here: boolean; dataDir: string; dbFile: string };
  /** Opens `owner`'s folder on the next launch. */
  select(owner: string): void;
  /**
   * Deletes the open account's data (Remove all data): its database and
   * images go, and the next launch starts like a fresh install. The
   * database must be closed first.
   */
  removeCurrent(): void;
}

export function openAccounts(userData: string): Accounts {
  const file = path.join(userData, FILE);
  let raw: unknown = null;
  let text: string | null = null;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    // First launch with accounts: the data so far lives in userData itself.
  }
  if (text !== null) {
    try {
      raw = JSON.parse(text);
    } catch (error) {
      // Unreadable (an older crash mid-write): kept beside it, since the
      // next save starts the registry over and which folder is whose would
      // be lost. Before the app's error log exists, so only the console.
      copyFileSync(file, `${file}.bak`);
      console.error(
        `[accounts] ${FILE} couldn’t be read; kept as ${FILE}.bak:`,
        error,
      );
    }
  }
  let state = readRegistry(raw);
  const listeners = new Set<() => void>();
  // Whole or not at all: a crash mid-write leaves the last good file.
  const save = () => {
    const next = `${file}.tmp`;
    writeFileSync(next, JSON.stringify(state, null, 2), { mode: 0o600 });
    renameSync(next, file);
    for (const listener of listeners) listener();
  };
  const update = (next: Omit<RegistryFile, 'current' | 'dirs'>) => {
    state = withLegacy(next);
    save();
  };
  // An earlier version's file becomes version 2 on first launch.
  if (raw && (raw as { version?: unknown }).version !== 2) save();

  const entryOf = (owner: string) =>
    state.accounts.find((entry) => entry.key === owner);
  // No account open (first launch, after Remove all data, adding one):
  // userData itself while nobody owns it, else a folder nobody owns.
  const unowned = () => {
    const taken = new Set(state.accounts.map((entry) => entry.dir));
    if (!taken.has('.')) return '.';
    for (let n = 1; ; n++) {
      const dir = path.join('accounts', n === 1 ? 'unowned' : `unowned-${n}`);
      if (!taken.has(dir)) return dir;
    }
  };
  const dirOf = (owner: string | null) =>
    owner ? (entryOf(owner)?.dir ?? folderFor(owner)) : unowned();
  const absolute = (dir: string) => path.resolve(userData, dir);
  let openDir = dirOf(state.lastShown);
  let dataDir = absolute(openDir);
  makePrivateDir(userData);
  makePrivateDir(dataDir);

  const withEntry = (owner: string, dir: string) =>
    entryOf(owner)
      ? state.accounts
      : [
          ...state.accounts,
          { key: owner, slug: slugFor(owner), dir, signedIn: false },
        ];

  const accounts: Accounts = {
    get dataDir() {
      return dataDir;
    },
    get dbFile() {
      return dbIn(dataDir);
    },
    shown: () => state.lastShown,
    show(owner) {
      openDir = dirOf(owner);
      dataDir = absolute(openDir);
      makePrivateDir(dataDir);
      update({ ...state, lastShown: owner });
    },
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    list: () => state.accounts.map((entry) => ({ ...entry })),
    claim(owner) {
      if (state.lastShown) return;
      update({
        version: 2,
        accounts: withEntry(owner, openDir).map((entry) =>
          entry.key === owner ? { ...entry, dir: openDir } : entry,
        ),
        lastShown: owner,
      });
    },
    describe(owner, details) {
      const entry = entryOf(owner);
      if (!entry) return;
      const { grant, ...rest } = details;
      const next: AccountEntry = { ...entry, ...rest };
      if (grant === null) delete next.grant;
      else if (grant !== undefined) next.grant = grant;
      if (isEqual(next, entry)) return;
      update({
        ...state,
        accounts: state.accounts.map((each) =>
          each.key === owner ? next : each,
        ),
      });
    },
    prepare(owner) {
      if (state.lastShown === owner || (!state.lastShown && !entryOf(owner))) {
        accounts.claim(owner);
        return { here: true, dataDir, dbFile: accounts.dbFile };
      }
      const dir = entryOf(owner)?.dir ?? folderFor(owner);
      update({ ...state, accounts: withEntry(owner, dir) });
      makePrivateDir(absolute(dir));
      return {
        here: false,
        dataDir: absolute(dir),
        dbFile: dbIn(absolute(dir)),
      };
    },
    select(owner) {
      update({ ...state, lastShown: owner });
    },
    removeCurrent() {
      for (const name of [
        ...[DB_FILE, CACHE_FILE, BEFORE_SPLIT_FILE].flatMap((file) => [
          file,
          `${file}-wal`,
          `${file}-shm`,
        ]),
        'attachments',
      ]) {
        rmSync(path.join(dataDir, name), { recursive: true, force: true });
      }
      update({
        version: 2,
        accounts: state.accounts.filter(
          (entry) => entry.key !== state.lastShown,
        ),
        lastShown: null,
      });
    },
  };
  return accounts;
}
