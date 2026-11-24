// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { testDatabase } from '../../../test/db';
import { repositoriesOf } from '../repositories';

vi.mock('electron', () => {
  throw new Error('the repositories need no Electron');
});

describe('a connection’s repositories', () => {
  it('are made once and shared by whoever asks', () => {
    const db = testDatabase();
    expect(repositoriesOf(db).rules).toBe(repositoriesOf(db).rules);
    expect(repositoriesOf(db).decisions).toBe(repositoriesOf(db).decisions);
  });

  it('are another connection’s own', () => {
    expect(repositoriesOf(testDatabase()).rules).not.toBe(
      repositoriesOf(testDatabase()).rules,
    );
  });
});
