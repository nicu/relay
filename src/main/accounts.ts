// Per-account storage (docs/data-layer.md › Accounts): each Jira account
// keeps its own folder (database, attachment images), so signing out deletes
// nothing and signing back in finds everything as it was. `accounts.json` in
// userData says which folder is whose and which one is open.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const FILE = 'accounts.json';
export const DB_FILE = 'relay.db';
/** The database's name before the app was Relay. */
const LEGACY_DB_FILE = 'jira-assistant.db';

/** A folder's database file, renamed from its old name the first time. */
function dbIn(dir: string) {
  const file = path.join(dir, DB_FILE);
  const legacy = path.join(dir, LEGACY_DB_FILE);
  if (!existsSync(file) && existsSync(legacy)) {
    for (const suffix of ['', '-wal', '-shm']) {
      if (existsSync(legacy + suffix))
        renameSync(legacy + suffix, file + suffix);
    }
  }
  return file;
}

interface AccountsFile {
  /** The account whose folder is open; null until one is known. */
  current: string | null;
  /** Folder of each account, relative to userData ('.' is userData itself). */
  dirs: Record<string, string>;
}

/** Who owns stored Jira data: the site and the account on it. */
export const ownerKey = (siteUrl: string, accountId: string) =>
  `${siteUrl} ${accountId}`;

export interface Accounts {
  /** The open account's folder: its database and attachment images. */
  dataDir: string;
  dbFile: string;
  /** Records that the open folder is `owner`'s, if no one owns it yet. */
  claim(owner: string): void;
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
  let state: AccountsFile = { current: null, dirs: {} };
  try {
    const read = JSON.parse(
      readFileSync(file, 'utf8'),
    ) as Partial<AccountsFile>;
    state = {
      current: typeof read.current === 'string' ? read.current : null,
      dirs: read.dirs && typeof read.dirs === 'object' ? read.dirs : {},
    };
  } catch {
    // First launch with accounts: the data so far lives in userData itself.
  }
  const save = () => writeFileSync(file, JSON.stringify(state, null, 2));

  // A folder name from the owner: readable, and nothing that escapes it.
  const folderFor = (owner: string) =>
    path.join(
      'accounts',
      owner
        .replace(/^https?:\/\//, '')
        .replace(/[^\w.-]+/g, '_')
        .replace(/\.{2,}/g, '_'),
    );
  // No account open (first launch, after Remove all data): userData itself
  // while nobody owns it, else a fresh folder of its own.
  const unowned = Object.values(state.dirs).includes('.')
    ? path.join('accounts', 'unowned')
    : '.';
  const openDir = state.current
    ? (state.dirs[state.current] ?? folderFor(state.current))
    : unowned;
  const absolute = (dir: string) => path.resolve(userData, dir);
  const dataDir = absolute(openDir);
  mkdirSync(dataDir, { recursive: true });

  const accounts: Accounts = {
    dataDir,
    dbFile: dbIn(dataDir),
    claim(owner) {
      if (state.current) return;
      state = { current: owner, dirs: { ...state.dirs, [owner]: openDir } };
      save();
    },
    prepare(owner) {
      if (state.current === owner || (!state.current && !state.dirs[owner])) {
        accounts.claim(owner);
        return { here: true, dataDir, dbFile: accounts.dbFile };
      }
      const dir = state.dirs[owner] ?? folderFor(owner);
      state = { ...state, dirs: { ...state.dirs, [owner]: dir } };
      save();
      mkdirSync(absolute(dir), { recursive: true });
      return {
        here: false,
        dataDir: absolute(dir),
        dbFile: dbIn(absolute(dir)),
      };
    },
    select(owner) {
      state = { ...state, current: owner };
      save();
    },
    removeCurrent() {
      for (const name of [
        DB_FILE,
        `${DB_FILE}-wal`,
        `${DB_FILE}-shm`,
        'attachments',
      ]) {
        rmSync(path.join(dataDir, name), { recursive: true, force: true });
      }
      const dirs = { ...state.dirs };
      if (state.current) delete dirs[state.current];
      state = { current: null, dirs };
      save();
    },
  };
  return accounts;
}
