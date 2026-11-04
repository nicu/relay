// Identifiers as words (plan §4.3): `TravelProtectionService` → "Travel
// protection", `REFUND_WINDOW_DAYS` → refund window days, `threeDS` → 3DS.
// Pure and locale-free: case is changed only for ASCII letters.

/** `ThreeDSRedirect` → Three, DS, Redirect; `send_payment-receipt` → send, payment, receipt. */
export function splitWords(identifier: string): string[] {
  return (
    identifier.match(/\d+[A-Z]*(?![a-z])|[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g) ??
    []
  );
}

const NUMBERS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
};

const lower = (word: string) => word.replace(/[A-Z]/g, (c) => c.toLowerCase());
const upper = (word: string) => word.replace(/[a-z]/g, (c) => c.toUpperCase());
const isAcronym = (word: string) => /^[A-Z]{2,}$|^\d+[A-Z]+$/.test(word);

/** A number word glued to the acronym after it, as the product spells it: Three, DS → 3DS. */
export function joinNumberAcronyms(words: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const digit = NUMBERS[lower(words[i])];
    const next = words[i + 1];
    if (digit && next && /^[A-Z]{1,4}$/.test(next)) {
      out.push(digit + next);
      i++;
    } else out.push(words[i]);
  }
  return out;
}

/** Words that name what code is, not what it's about. */
const SUFFIXES = new Set(
  [
    'service',
    'services',
    'controller',
    'handler',
    'manager',
    'provider',
    'repository',
    'repo',
    'factory',
    'helper',
    'helpers',
    'util',
    'utils',
    'component',
    'page',
    'view',
    'dto',
    'model',
    'options',
    'config',
    'configuration',
    'client',
    'store',
    'impl',
    'base',
    'container',
    'presenter',
    'layout',
    'props',
    'state',
  ].map(lower),
);

/** Verbs a function's name starts with, before what it's about. */
const VERBS = new Set([
  'get',
  'set',
  'send',
  'create',
  'update',
  'delete',
  'remove',
  'add',
  'handle',
  'use',
  'make',
  'build',
  'is',
  'has',
  'can',
  'should',
  'fetch',
  'load',
  'save',
  'render',
  'compute',
  'calculate',
  'find',
  'on',
  'to',
  'parse',
  'format',
  'validate',
  'apply',
  'check',
  'run',
  'process',
  'try',
  'ensure',
  'init',
  'register',
  'map',
  'show',
  'open',
  'read',
  'write',
  'do',
]);

/**
 * A declaration's name as a concept's name, or null when nothing is left:
 * `TravelProtectionService` → "Travel protection", `IRefundService` →
 * "Refund", `sendPaymentReceipt` (a function) → "Payment receipt",
 * `ThreeDSRedirect` → "3DS redirect".
 */
export function conceptName(
  identifier: string,
  kind: 'type' | 'interface' | 'function',
): string | null {
  let words = splitWords(identifier);
  // C#'s interface prefix: IRefundService.
  if (kind === 'interface' && words[0] === 'I' && words.length > 1)
    words = words.slice(1);
  if (kind === 'function' && words.length > 1 && VERBS.has(lower(words[0])))
    words = words.slice(1);
  while (words.length > 1 && SUFFIXES.has(lower(words[words.length - 1])))
    words = words.slice(0, -1);
  if (words.length === 1 && SUFFIXES.has(lower(words[0]))) return null;
  return phrase(joinNumberAcronyms(words));
}

/**
 * Words as a phrase: the first capitalised, the rest lower case, acronyms
 * kept (unless every word was upper case, as in a constant's name).
 */
export function phrase(words: readonly string[]): string | null {
  // A constant's name (REFUND_WINDOW_DAYS) is all upper case; a lone short
  // one (3DS, AMEX) is an acronym.
  const shouting =
    words.every((word) => !/[a-z]/.test(word)) &&
    !(words.length === 1 && isAcronym(words[0]) && words[0].length <= 4);
  const out = words.map((word, index) => {
    const kept = !shouting && isAcronym(word) ? word : lower(word);
    return index === 0 ? upper(kept.slice(0, 1)) + kept.slice(1) : kept;
  });
  const text = out.join(' ');
  return text.length >= 3 && /[a-z]/i.test(text) ? text : null;
}

/** Folders that say where code is, not what it's about. */
const GENERIC_FOLDERS = new Set([
  'src',
  'source',
  'lib',
  'libs',
  'app',
  'apps',
  'components',
  'utils',
  'util',
  'services',
  'index',
  'test',
  'tests',
  '__tests__',
  '__mocks__',
  'controllers',
  'models',
  'views',
  'pages',
  'hooks',
  'helpers',
  'common',
  'shared',
  'core',
  'internal',
  'public',
  'private',
  'dist',
  'build',
  'bin',
  'obj',
  'packages',
  'modules',
  'config',
  'configs',
  'api',
  'server',
  'client',
  'main',
  'renderer',
  'features',
  'types',
  'styles',
  'assets',
  'scripts',
  'e2e',
  'spec',
  'specs',
  'fixtures',
  'mocks',
  'interfaces',
  'dtos',
  'entities',
  'repositories',
  'providers',
  'handlers',
  'migrations',
  'properties',
  'infrastructure',
  'domain',
  'application',
  'web',
  'frontend',
  'backend',
  'containers',
  'presenters',
  'layouts',
  'primitives',
  'store',
  'stores',
  'data',
  'db',
  'resources',
  'static',
  'vendor',
  'node_modules',
  'extensions',
  'contracts',
  'abstractions',
  'implementations',
  'templates',
]);

/** A folder's name as a concept's name, or null when it's generic. */
export function folderName(segment: string): string | null {
  if (/^[._]/.test(segment) || GENERIC_FOLDERS.has(lower(segment))) return null;
  // `Acme.Payments` → Payments: a .NET project's folder names its namespace.
  const last = segment.split('.').filter(Boolean).pop() ?? segment;
  if (GENERIC_FOLDERS.has(lower(last))) return null;
  return phrase(joinNumberAcronyms(splitWords(last)));
}
