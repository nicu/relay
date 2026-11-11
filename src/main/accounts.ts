// Per-account storage (docs/data-layer.md › Accounts): each Jira account
// keeps its own folder (database, attachment images), so signing out deletes
// nothing and signing back in finds everything as it was. `accounts.json` in
// userData says which folder is whose and which one is open.

import {
  chmodSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const FILE = 'accounts.json';
export const DB_FILE = 'relay.db';
/** Product knowledge's index, beside the database (db/knowledge-index.ts). */
export const KNOWLEDGE_FILE = 'knowledge.db';
/** The code index (docs/plans/code-index.md), beside the app's database. */
export const CODE_FILE = 'code.db';
/** Search by meaning's embeddings cache, beside the database (db/embeddings.ts). */
export const EMBEDDINGS_FILE = 'embeddings.db';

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
  const save = () =>
    writeFileSync(file, JSON.stringify(state, null, 2), { mode: 0o600 });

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
  makePrivateDir(userData);
  makePrivateDir(dataDir);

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
      makePrivateDir(absolute(dir));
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
        // Product knowledge's index (db/knowledge-index.ts): Jira text and code.
        KNOWLEDGE_FILE,
        `${KNOWLEDGE_FILE}-wal`,
        `${KNOWLEDGE_FILE}-shm`,
        // The code index (db/code-index.ts): facts parsed from repositories.
        CODE_FILE,
        `${CODE_FILE}-wal`,
        `${CODE_FILE}-shm`,
        // Search by meaning's vectors of that text (db/embeddings.ts).
        EMBEDDINGS_FILE,
        `${EMBEDDINGS_FILE}-wal`,
        `${EMBEDDINGS_FILE}-shm`,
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
