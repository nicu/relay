// The browser extension's sites (docs/plans/browser-bridge.md › Access): off
// everywhere until the user turns a host, or a domain with its subdomains,
// on. Pure, so the extension and its tests decide the same way.

/** `booking.acme.com` (that host only) or `*.acme.com` (it and every subdomain). */
export interface SiteRule {
  pattern: string;
  on: boolean;
}

const wildcard = (pattern: string) =>
  pattern.startsWith('*.') ? pattern.slice(2) : null;

/** A host or `*.domain`, lower case, no port or path; null if it isn't one. */
export function normalizePattern(text: string): string | null {
  const value = text.trim().toLowerCase();
  const domain = wildcard(value) ?? value;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(domain)) return null;
  if (domain.split('.').some((label) => !label || label.startsWith('-')))
    return null;
  return value;
}

/** Whether `pattern` covers `host`. */
export function matches(pattern: string, host: string) {
  const domain = wildcard(pattern);
  if (domain === null) return pattern === host;
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * How specific a matching rule is: an exact host beats any wildcard, a longer
 * wildcard a shorter one.
 */
const weight = (pattern: string) =>
  wildcard(pattern) === null ? Number.MAX_SAFE_INTEGER : pattern.length;

/** The rule that decides `host`: the most specific that covers it. */
export function ruleFor(rules: readonly SiteRule[], host: string) {
  let best: SiteRule | undefined;
  for (const rule of rules) {
    if (!matches(rule.pattern, host)) continue;
    // Equal weight (the same pattern twice): off wins.
    if (
      !best ||
      weight(rule.pattern) > weight(best.pattern) ||
      (weight(rule.pattern) === weight(best.pattern) && !rule.on)
    )
      best = rule;
  }
  return best;
}

/** Whether the extension is on for `host`. */
export const isOn = (rules: readonly SiteRule[], host: string) =>
  ruleFor(rules, host)?.on ?? false;

/** The host of a page's URL, if it's a web page (http or https). */
export function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.hostname.toLowerCase()
      : null;
  } catch {
    return null;
  }
}

/**
 * The domain a host's wildcard is offered for: the host without its first
 * label (`booking.acme.com` → `acme.com`), the host itself when it has only
 * two (`acme.com`), none for a single label (`localhost`).
 */
export function parentDomain(host: string): string | null {
  const labels = host.split('.');
  if (labels.length < 2 || /^\d+$/.test(labels[labels.length - 1])) return null;
  return labels.length === 2 ? host : labels.slice(1).join('.');
}

/** `rules` with `pattern` set to `on`, replacing a rule of that pattern. */
export const setRule = (
  rules: readonly SiteRule[],
  pattern: string,
  on: boolean,
): SiteRule[] => [
  ...rules.filter((rule) => rule.pattern !== pattern),
  { pattern, on },
];

/** `rules` without `pattern`. */
export const removeRule = (rules: readonly SiteRule[], pattern: string) =>
  rules.filter((rule) => rule.pattern !== pattern);

/** Chrome's match patterns for a rule's permission. */
export function originsOf(pattern: string): string[] {
  const domain = wildcard(pattern);
  return domain === null
    ? [`*://${pattern}/*`]
    : [`*://${domain}/*`, `*://*.${domain}/*`];
}
