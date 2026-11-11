// HTTP routes and the calls that reach them, by their literal paths
// (docs/plans/code-index.md › Rules): a route's verb and path as one shape
// whatever framework wrote it, Next.js routes from file paths, and a call's
// URL matched to a route in any linked repository.

const VERBS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

/**
 * The HTTP verb a name says: `get`, `Get`, `HttpGet`, `MapPost`,
 * `GetAsync`, `PostAsJsonAsync`, `GetFromJsonAsync`, `all` → `ANY`; null
 * for a name that says none.
 */
export function verbOf(name: string): string | null {
  const bare = name
    .replace(/^(Http|Map)/, '')
    .replace(/(AsJson|FromJson)?Async$/, '')
    .toUpperCase();
  if (VERBS.includes(bare)) return bare;
  if (bare === 'ALL' || bare === 'ANY') return 'ANY';
  return null;
}

/** A string literal's text: quotes, `@` and `$` prefixes off. */
export function unquote(text: string): string {
  return text.replace(/^[@$]*(["'`])/, '').replace(/(["'`])$/, '');
}

/**
 * A path in one shape: a leading `/`, no trailing one, parameters
 * (`:id`, `{id}`, `{id:int}`, `[id]`, `${id}`) as `:param`.
 */
export function normalizePath(path: string): string {
  const clean = path
    .trim()
    .replace(/\$\{[^}]*\}/g, ':param')
    .replace(/\{[^}]*\}/g, ':param')
    .replace(/\[\[?\.\.\.[^\]]*\]\]?/g, ':param')
    .replace(/\[[^\]]*\]/g, ':param')
    .replace(/[?#].*$/, '')
    .replace(/:[A-Za-z_]\w*\??/g, ':param')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '');
  return clean.startsWith('/') ? clean : `/${clean}`;
}

/** Two path parts joined: a controller's prefix and a method's path. */
export function joinPaths(prefix: string, path: string): string {
  if (path.startsWith('/') && prefix && !path.startsWith(prefix)) {
    // ASP.NET: a method's absolute route (`/x` or `~/x`) ignores the prefix.
    return normalizePath(path);
  }
  return normalizePath(`${prefix}/${path}`);
}

/**
 * ASP.NET's tokens: `[controller]` is the class's name without
 * `Controller`, `[action]` the method's.
 */
export function aspNetTokens(
  path: string,
  className: string | undefined,
  method: string | undefined,
): string {
  return path
    .replace(/\[controller\]/gi, (className ?? '').replace(/Controller$/, ''))
    .replace(/\[action\]/gi, method ?? '');
}

/**
 * A Next.js route from its file: `app/api/orders/[id]/route.ts` is
 * `/api/orders/:param` (its exported GET, POST… are the verbs), and
 * `pages/api/orders.ts` is `/api/orders` (any verb). Null for other files.
 */
export function nextRoute(
  path: string,
): { path: string; style: 'app' | 'pages' } | null {
  const app = /(?:^|\/)app\/(.*?)\/?route\.(?:ts|tsx|js|jsx|mts)$/.exec(path);
  if (app) {
    // Route groups `(shop)` don't show in the URL.
    const parts = app[1]
      .split('/')
      .filter((part) => part && !/^\(.*\)$/.test(part));
    return { path: normalizePath(parts.join('/')), style: 'app' };
  }
  const pages = /(?:^|\/)pages\/(api\/.*?)\.(?:ts|tsx|js|jsx)$/.exec(path);
  if (pages) {
    return {
      path: normalizePath(pages[1].replace(/\/index$/, '')),
      style: 'pages',
    };
  }
  return null;
}

/** A URL's path, the origin off: `https://billing/api/x?y` → `/api/x`; a template's `${base}` start too. */
export function urlPath(url: string): string {
  const withoutOrigin = url
    .replace(/^[a-z]+:\/\/[^/]*/i, '')
    // `${API_URL}/orders`: a leading substitution is the origin.
    .replace(/^\$\{[^}]*\}/, '');
  return normalizePath(withoutOrigin);
}

/** A route as matching reads it. */
export interface RouteKey {
  verb: string;
  path: string;
}

/**
 * Whether a call to `url` with `verb` reaches the route: `resolved` when
 * its whole path is the route's, `name-match` when the route's path is its
 * tail (a base path before it) or either verb isn't known; null when not.
 */
export function matchRoute(
  call: { verb: string | null; url: string },
  route: RouteKey,
): 'resolved' | 'name-match' | null {
  const verbs = !call.verb || route.verb === 'ANY' || call.verb === route.verb;
  if (!verbs) return null;
  // Paths compare without case: ASP.NET's routes ignore it, and
  // `[controller]` keeps the class's capitals.
  const callParts = urlPath(call.url).toLowerCase().split('/').filter(Boolean);
  const routeParts = route.path.toLowerCase().split('/').filter(Boolean);
  if (routeParts.length === 0 || callParts.length < routeParts.length)
    return null;
  const tail = callParts.slice(callParts.length - routeParts.length);
  const same = routeParts.every(
    (part, i) => part === ':param' || tail[i] === ':param' || part === tail[i],
  );
  if (!same) return null;
  // At least one literal part in common, or `/:param` would match anything.
  if (!routeParts.some((part, i) => part !== ':param' && part === tail[i]))
    return null;
  return callParts.length === routeParts.length &&
    call.verb &&
    route.verb !== 'ANY'
    ? 'resolved'
    : 'name-match';
}
