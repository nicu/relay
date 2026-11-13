import { readStore } from './useStore';

// What a window keeps in its storage (folds, filters, panel sizes, view
// modes, chat tabs) is the shown account's: nothing is shared between
// accounts (docs/plans/multi-account.md › Nothing shared). Read as the page
// loads; a switch reloads the page.

/** The shown account's key, or '' with no app around (a test). */
function shownAccount() {
  try {
    return (
      (readStore('accounts') ?? []).find((account) => account.shown)?.key ?? ''
    );
  } catch {
    return '';
  }
}

const shown = shownAccount();

/** Where `key` is kept for the shown account. */
export const accountKey = (key: string) => (shown ? `${key}@${shown}` : key);

/**
 * The shown account's value under `key`. One kept before each account had
 * its own is where each account starts (`moveOld`: taken by the first
 * account to read it, for what names one account's things).
 */
export function readAccountItem(
  key: string,
  { moveOld = false }: { moveOld?: boolean } = {},
): string | null {
  const own = accountKey(key);
  const value = localStorage.getItem(own);
  if (value !== null || own === key) return value;
  const old = localStorage.getItem(key);
  if (old === null) return null;
  localStorage.setItem(own, old);
  if (moveOld) localStorage.removeItem(key);
  return old;
}

/** Keeps `value` under `key` for the shown account. */
export const writeAccountItem = (key: string, value: string) =>
  localStorage.setItem(accountKey(key), value);
