// @vitest-environment node
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openAccounts, readRegistry, removeRetiredFiles } from '../accounts';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const userDataWith = (registry?: unknown) => {
  const userData = mkdtempSync(path.join(tmpdir(), 'relay-accounts-'));
  made.push(userData);
  if (registry !== undefined)
    writeFileSync(
      path.join(userData, 'accounts.json'),
      JSON.stringify(registry),
    );
  return userData;
};
const stored = (userData: string) =>
  JSON.parse(readFileSync(path.join(userData, 'accounts.json'), 'utf8'));

const work = 'https://work.atlassian.net acc-1';
const side = 'https://side.atlassian.net acc-2';

describe('Remove all data', () => {
  it('deletes the account’s database and an earlier version’s index, and keeps other files', () => {
    const accounts = openAccounts(userDataWith());
    const index = path.join(accounts.dataDir, 'knowledge.db');
    const files = [
      accounts.dbFile,
      `${accounts.dbFile}-wal`,
      index,
      `${index}-wal`,
      `${index}-shm`,
    ];
    for (const file of files) writeFileSync(file, 'data');
    const other = path.join(accounts.dataDir, 'notes.txt');
    writeFileSync(other, 'kept');

    accounts.removeCurrent();

    expect(files.filter((file) => existsSync(file))).toEqual([]);
    expect(existsSync(other)).toBe(true);
  });

  it('drops the account from the registry and keeps the others', () => {
    const userData = userDataWith({
      current: work,
      dirs: { [work]: '.', [side]: 'accounts/side' },
    });
    const accounts = openAccounts(userData);

    accounts.removeCurrent();

    expect(accounts.list().map((entry) => entry.key)).toEqual([side]);
    expect(stored(userData).lastShown).toBeNull();
  });
});

describe('Files an earlier version kept', () => {
  it('deletes product knowledge’s index and embeddings, and nothing else', () => {
    const accounts = openAccounts(userDataWith());
    const retired = ['knowledge.db', 'knowledge.db-wal', 'embeddings.db'].map(
      (name) => path.join(accounts.dataDir, name),
    );
    for (const file of [...retired, accounts.dbFile])
      writeFileSync(file, 'data');

    removeRetiredFiles(accounts.dataDir);

    expect(retired.filter((file) => existsSync(file))).toEqual([]);
    expect(existsSync(accounts.dbFile)).toBe(true);
  });
});

describe('The registry, version 2', () => {
  it('starts empty on a fresh install, opening userData itself', () => {
    expect(readRegistry(null)).toMatchObject({
      version: 2,
      accounts: [],
      lastShown: null,
    });
    const userData = userDataWith();
    expect(openAccounts(userData).dataDir).toBe(path.resolve(userData));
  });

  it('turns each folder of an earlier version into an account, only the open one signed in', () => {
    const userData = userDataWith({
      current: side,
      dirs: { [work]: '.', [side]: 'accounts/side.atlassian.net_acc-2' },
    });
    const accounts = openAccounts(userData);

    expect(accounts.dataDir).toBe(
      path.resolve(userData, 'accounts/side.atlassian.net_acc-2'),
    );
    expect(accounts.list()).toEqual([
      {
        key: work,
        slug: 'work.atlassian.net_acc-1',
        dir: '.',
        signedIn: false,
      },
      {
        key: side,
        slug: 'side.atlassian.net_acc-2',
        dir: 'accounts/side.atlassian.net_acc-2',
        signedIn: true,
      },
    ]);
    // Written as version 2 at once, still readable by an earlier build.
    expect(stored(userData)).toMatchObject({
      version: 2,
      lastShown: side,
      current: side,
      dirs: { [work]: '.', [side]: 'accounts/side.atlassian.net_acc-2' },
    });
  });

  it('opens a fresh folder when nobody is current and userData is someone’s', () => {
    const userData = userDataWith({ current: null, dirs: { [work]: '.' } });
    const accounts = openAccounts(userData);
    expect(accounts.dataDir).toBe(path.resolve(userData, 'accounts/unowned'));
  });

  it('claims the open folder for the first account to sign in', () => {
    const userData = userDataWith();
    const accounts = openAccounts(userData);

    accounts.claim(work);
    accounts.describe(work, {
      site: { name: 'Work', url: 'https://work.atlassian.net' },
      email: 'ana@work.test',
      signedIn: true,
      grant: 'oauth:acc-1',
    });

    expect(openAccounts(userData).list()).toEqual([
      {
        key: work,
        slug: 'work.atlassian.net_acc-1',
        dir: '.',
        site: { name: 'Work', url: 'https://work.atlassian.net' },
        email: 'ana@work.test',
        signedIn: true,
        grant: 'oauth:acc-1',
      },
    ]);
    expect(stored(userData).lastShown).toBe(work);
  });

  it('gives a second account its own folder, opened on the next launch', () => {
    const userData = userDataWith();
    const accounts = openAccounts(userData);
    accounts.claim(work);

    const where = accounts.prepare(side);
    accounts.select(side);

    expect(where.here).toBe(false);
    expect(openAccounts(userData).dataDir).toBe(where.dataDir);
    expect(
      openAccounts(userData)
        .list()
        .map((entry) => entry.key),
    ).toEqual([work, side]);
  });

  it('forgets a grant when the account signs in with a token instead', () => {
    const accounts = openAccounts(userDataWith());
    accounts.claim(work);
    accounts.describe(work, { signedIn: true, grant: 'oauth:acc-1' });
    accounts.describe(work, { grant: null });
    expect(accounts.list()[0]).not.toHaveProperty('grant');
  });

  it('ignores what it can’t read', () => {
    expect(
      readRegistry({
        version: 2,
        accounts: [{ dir: '.' }, null],
        lastShown: 'x',
      }),
    ).toMatchObject({ accounts: [], lastShown: null });
    expect(readRegistry({ dirs: { [work]: 3 } }).accounts).toEqual([]);
  });
});

describe('Switching the open folder', () => {
  it('opens another account’s folder in place, and a free one to add an account', () => {
    const userData = userDataWith({
      current: work,
      dirs: { [work]: '.', [side]: 'accounts/side' },
    });
    const accounts = openAccounts(userData);
    const heard: (string | null)[] = [];
    accounts.onChange(() => heard.push(accounts.shown()));

    accounts.show(side);
    expect(accounts.dataDir).toBe(path.resolve(userData, 'accounts/side'));
    expect(accounts.dbFile).toBe(
      path.resolve(userData, 'accounts/side/relay.db'),
    );
    expect(stored(userData).lastShown).toBe(side);

    accounts.show(null);
    expect(accounts.dataDir).toBe(path.resolve(userData, 'accounts/unowned'));
    expect(accounts.shown()).toBeNull();
    expect(heard).toEqual([side, null]);
  });

  it('claims the free folder for the account signed in there, and the next one gets another', () => {
    const userData = userDataWith({ current: work, dirs: { [work]: '.' } });
    const accounts = openAccounts(userData);
    accounts.show(null);
    expect(accounts.prepare(side).here).toBe(true);

    accounts.show(null);
    expect(accounts.dataDir).toBe(path.resolve(userData, 'accounts/unowned-2'));
  });
});
