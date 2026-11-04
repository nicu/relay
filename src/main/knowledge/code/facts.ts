// What a source file shows, before it's placed in a repository and a
// revision: the facts the language readers (typescript.ts, csharp.ts)
// find, and the rules they share for what counts as a call, a guard or a
// template.

import { byCodeUnits } from '../../../shared/knowledge/hash';
import type { CodeEvidenceDraft } from '../../../shared/knowledge/types';

/** One piece of code evidence within a file. */
export type Fact = Pick<
  CodeEvidenceDraft,
  'line' | 'symbol' | 'kind' | 'detail' | 'value'
>;

/** A declaration that may name a concept. */
export interface Declared {
  name: string;
  kind: 'type' | 'interface' | 'function';
}

/** A doc comment on a symbol others can use. */
export interface Doc {
  symbol: string;
  text: string;
}

/** Everything one file's text gives, whatever its repository, path or revision. */
export interface FileFacts {
  evidence: Fact[];
  declared: Declared[];
  docs: Doc[];
}

export const NO_FACTS: FileFacts = { evidence: [], declared: [], docs: [] };

/** Receivers whose calls say nothing about the product. */
const NOISE_RECEIVERS = new Set([
  'console',
  'JSON',
  'Math',
  'logger',
  'log',
  '_logger',
  'Logger',
  'String',
  'Array',
  'Object',
  'Promise',
  'Number',
  'Boolean',
  'Date',
  'Reflect',
  'Symbol',
  'Intl',
  'Buffer',
  'process',
  'Console',
  'Debug',
  'Trace',
  'Convert',
  'Task',
  'Enumerable',
  'Guid',
  'DateTime',
  'TimeSpan',
  'Encoding',
  'Assert',
  'expect',
  'vi',
  'jest',
]);

/** Map, Set, array, string and LINQ methods, and test and timer helpers. */
const NOISE_CALLEES = new Set([
  // Map, Set, arrays, strings, promises
  'get',
  'set',
  'has',
  'delete',
  'clear',
  'add',
  'push',
  'pop',
  'shift',
  'unshift',
  'slice',
  'splice',
  'map',
  'filter',
  'reduce',
  'forEach',
  'find',
  'findIndex',
  'findLast',
  'some',
  'every',
  'includes',
  'indexOf',
  'lastIndexOf',
  'join',
  'concat',
  'sort',
  'reverse',
  'keys',
  'values',
  'entries',
  'flat',
  'flatMap',
  'fill',
  'at',
  'then',
  'catch',
  'finally',
  'toString',
  'valueOf',
  'trim',
  'split',
  'replace',
  'replaceAll',
  'toLowerCase',
  'toUpperCase',
  'startsWith',
  'endsWith',
  'padStart',
  'padEnd',
  'match',
  'matchAll',
  'test',
  'exec',
  'bind',
  'call',
  'apply',
  // C# collections, LINQ, strings
  'Add',
  'AddRange',
  'Remove',
  'Clear',
  'Contains',
  'ContainsKey',
  'TryGetValue',
  'ToList',
  'ToArray',
  'ToDictionary',
  'ToString',
  'Equals',
  'GetHashCode',
  'Select',
  'SelectMany',
  'Where',
  'Any',
  'All',
  'First',
  'FirstOrDefault',
  'Last',
  'LastOrDefault',
  'Single',
  'SingleOrDefault',
  'Count',
  'Sum',
  'Min',
  'Max',
  'OrderBy',
  'OrderByDescending',
  'ThenBy',
  'GroupBy',
  'Skip',
  'Take',
  'Distinct',
  'ConfigureAwait',
  'Trim',
  'Split',
  'Replace',
  'Format',
  'Join',
  'StartsWith',
  'EndsWith',
  'IsNullOrEmpty',
  'IsNullOrWhiteSpace',
  'ToLower',
  'ToUpper',
  'ToLowerInvariant',
  'ToUpperInvariant',
  'nameof',
  // Language and runtime helpers
  'require',
  'super',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'parseInt',
  'parseFloat',
  'isNaN',
  'describe',
  'it',
  'expect',
]);

/** Calls that say nothing about the product: the receiver's or the callee's kind. */
export function isNoise(callee: string, receivers: readonly string[]): boolean {
  if (receivers.some((one) => NOISE_RECEIVERS.has(one))) return true;
  if (NOISE_CALLEES.has(callee)) return true;
  // Getters, and React's hooks.
  return /^(get|Get)([A-Z0-9_]|$)|^use[A-Z]/.test(callee);
}

/** Flag libraries' calls (OpenFeature, LaunchDarkly, Unleash, Microsoft.FeatureManagement). */
const FLAG_CALLS = new Set([
  'getBooleanValue',
  'getBooleanDetails',
  'variation',
  'boolVariation',
  'BoolVariation',
  'BoolVariationDetail',
  'isEnabled',
  'IsEnabled',
  'IsEnabledAsync',
]);

const FLAG_WORD = /flag|feature|toggle|enabled/i;

/**
 * Whether a call checks a flag: a known library's, or the team's own
 * wrapper, whose name or receiver says flag, feature, toggle or enabled.
 */
export function isFlagCall(
  callee: string,
  receivers: readonly string[],
): boolean {
  return (
    FLAG_CALLS.has(callee) ||
    FLAG_WORD.test(callee) ||
    (receivers.length > 0 && FLAG_WORD.test(receivers[receivers.length - 1]))
  );
}

const TEMPLATE_WORD = /template|e-?mail|mail|notification/i;

/** Whether a call's callee or receivers mention templates, mail or notifications. */
export const mentionsTemplate = (
  callee: string,
  receivers: readonly string[],
) =>
  TEMPLATE_WORD.test(callee) ||
  receivers.some((one) => TEMPLATE_WORD.test(one));

/** Whether a string argument mentions templates, mail or notifications. */
export const argumentMentionsTemplate = (value: string) =>
  TEMPLATE_WORD.test(value);

/** A string that names a template: no spaces, no address, not too long. */
export const isTemplateName = (value: string) =>
  /^[\w./-]{2,100}$/.test(value) && /[a-z]/i.test(value);

/** A constant's name: `REFUND_WINDOW_DAYS`. */
export const isUpperCase = (name: string) => /^[A-Z][A-Z0-9_]*$/.test(name);

/** A literal value, as code holds it. */
export type Literal =
  | string
  | number
  | boolean
  | null
  | Literal[]
  | { [key: string]: Literal };

/** Decodes a string literal's backslash escapes (`\n`, `\'`, `é`). */
export function unescape(text: string): string {
  return text.replace(
    /\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g,
    (_, code: string) => {
      if (code.startsWith('u{'))
        return String.fromCodePoint(parseInt(code.slice(2, -1), 16));
      if (code[0] === 'u' && code.length === 5)
        return String.fromCharCode(parseInt(code.slice(1), 16));
      if (code[0] === 'x' && code.length === 3)
        return String.fromCharCode(parseInt(code.slice(1), 16));
      const simple: Record<string, string> = {
        n: '\n',
        t: '\t',
        r: '\r',
        b: '\b',
        f: '\f',
        v: '\v',
        '0': '\0',
        '\n': '',
      };
      return simple[code] ?? code;
    },
  );
}

/** Evidence once per line, kind and detail (the projection's identity), in line order. */
export function settle(evidence: readonly Fact[]): Fact[] {
  const seen = new Set<string>();
  const out: Fact[] = [];
  for (const fact of evidence) {
    const key = `${fact.line}\0${fact.kind}\0${fact.detail}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(fact);
  }
  return out.sort(
    (a, b) =>
      a.line - b.line ||
      byCodeUnits(a.kind, b.kind) ||
      byCodeUnits(a.detail, b.detail),
  );
}
