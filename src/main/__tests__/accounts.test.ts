// @vitest-environment node
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openAccounts } from '../accounts';
import { knowledgeIndexFile } from '../db/knowledge-index';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Remove all data', () => {
  it('deletes the account’s database and product knowledge’s index, and keeps other files', () => {
    const userData = mkdtempSync(path.join(tmpdir(), 'relay-accounts-'));
    made.push(userData);
    const accounts = openAccounts(userData);
    const index = knowledgeIndexFile(accounts.dbFile);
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
});
