// The sites the extension is on for (docs/plans/browser-bridge.md › Access),
// kept in chrome.storage.local. Turning one on asks Chrome for that site's
// permission first (from the popup or options page: it needs the click);
// turning it off gives back what no other rule still needs.

import {
  normalizePattern,
  originsOf,
  removeRule,
  setRule,
  type SiteRule,
} from '../../src/shared/browser-sites';

const KEY = 'rules';

export async function loadRules(): Promise<SiteRule[]> {
  const stored = (await chrome.storage.local.get([KEY]))[KEY];
  return Array.isArray(stored) ? (stored as SiteRule[]) : [];
}

const saveRules = (rules: SiteRule[]) =>
  chrome.storage.local.set({ [KEY]: rules });

/** The origins that rules still on need. */
const neededOrigins = (rules: SiteRule[]) =>
  new Set(rules.filter((r) => r.on).flatMap((r) => originsOf(r.pattern)));

/** Gives back `pattern`'s origins that no rule still on needs. */
async function release(pattern: string, rules: SiteRule[]) {
  const needed = neededOrigins(rules);
  const spare = originsOf(pattern).filter((origin) => !needed.has(origin));
  if (spare.length === 0) return;
  // Chrome may refuse an origin it never granted on its own: nothing to do.
  await chrome.permissions.remove({ origins: spare }).catch(() => false);
}

/**
 * Sets `pattern` on or off. On asks Chrome for the site first, and is
 * refused (false) when the user says no there.
 */
export async function setSite(text: string, on: boolean): Promise<boolean> {
  const pattern = normalizePattern(text);
  if (!pattern) return false;
  if (on) {
    // Chrome refuses (throws) a site the manifest doesn't allow: not on.
    const granted = await chrome.permissions
      .request({ origins: originsOf(pattern) })
      .catch(() => false);
    if (!granted) return false;
  }
  const rules = setRule(await loadRules(), pattern, on);
  await saveRules(rules);
  if (!on) await release(pattern, rules);
  return true;
}

/** Forgets `pattern`'s rule, and its permission if nothing else needs it. */
export async function forgetSite(pattern: string) {
  const rules = removeRule(await loadRules(), pattern);
  await saveRules(rules);
  await release(pattern, rules);
}
