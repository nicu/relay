// What a handler's one-line signature says about a route's request and
// response (docs/plans/code-diagrams.md › Route catalogue): read from the
// signature the code index kept, never guessed. A type it can't read is
// left out rather than made up.

/** Wrappers whose one type argument is what the caller gets. */
const WRAPPERS = new Set([
  'Promise',
  'Observable',
  'Task',
  'ValueTask',
  'ActionResult',
  'Results',
  'Ok',
]);
/** Return types that say nothing about the body. */
const OPAQUE = new Set([
  'void',
  'any',
  'unknown',
  'IActionResult',
  'IResult',
  'ActionResult',
  'Task',
  'Response',
  'NextResponse',
]);

/** The text inside the signature's first parentheses, and what follows them. */
function splitParams(
  signature: string,
): { params: string; after: string; before: string } | null {
  const open = signature.indexOf('(');
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < signature.length; i++) {
    const char = signature[i];
    if (char === '(' || char === '<' || char === '[' || char === '{') depth++;
    else if (char === ')' || char === '>' || char === ']' || char === '}') {
      depth--;
      if (depth === 0 && char === ')')
        return {
          before: signature.slice(0, open),
          params: signature.slice(open + 1, i),
          after: signature.slice(i + 1),
        };
    }
  }
  return null;
}

/** Splits on commas at depth 0. */
function topLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if ('(<[{'.includes(char)) depth++;
    else if (')>]}'.includes(char)) depth--;
    else if (char === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (text.slice(start).trim()) parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** `Promise<Order>` → `Order`; `Task<ActionResult<Invoice>>` → `Invoice`. */
export function unwrapType(type: string): string {
  let text = type.trim();
  for (;;) {
    const match = /^([\w.]+)\s*<(.*)>$/.exec(text);
    const name = match?.[1].split('.').pop();
    if (!match || !name || !WRAPPERS.has(name)) return text;
    text = match[2].trim();
  }
}

const known = (type: string | undefined) => {
  if (!type) return undefined;
  const unwrapped = unwrapType(type);
  return unwrapped && !OPAQUE.has(unwrapped) ? unwrapped : undefined;
};

/** A TypeScript parameter's type (`@Body() dto: CreateOrder` → `CreateOrder`). */
function tsParamType(param: string): string | undefined {
  const colon = param.replace(/@\w+\([^)]*\)\s*/g, '').indexOf(':');
  if (colon < 0) return undefined;
  const bare = param.replace(/@\w+\([^)]*\)\s*/g, '');
  return (
    bare
      .slice(colon + 1)
      .split('=')[0]
      .trim() || undefined
  );
}

/** A C# parameter's type (`[FromBody] CreateInvoice body` → `CreateInvoice`). */
function csParamType(param: string): string | undefined {
  const bare = param
    .replace(/\[[^\]]*\]\s*/g, '')
    .split('=')[0]
    .trim();
  const words = bare.split(/\s+/);
  return words.length >= 2 ? words[words.length - 2] : undefined;
}

export interface SignatureTypes {
  /** The body it reads: a parameter marked as the body, or named `body`/`dto`. */
  request?: string;
  /** What it returns, wrappers (`Promise`, `Task`, `ActionResult`) taken off. */
  response?: string;
}

/**
 * A handler's request and response types, where its signature says them:
 * TypeScript (`find(@Param('id') id: string): Promise<Order>`) or C#
 * (`public async Task<ActionResult<Invoice>> Get(string id)`).
 */
export function signatureTypes(signature: string | undefined): SignatureTypes {
  if (!signature) return {};
  const parts = splitParams(signature);
  if (!parts) return {};
  const params = topLevel(parts.params);
  // TypeScript writes `name: Type`; C# `Type name`.
  const typescript =
    params.some((param) => param.includes(':')) ||
    /^\s*:/.test(parts.after) ||
    /\bfunction\b|=>/.test(signature);
  const result: SignatureTypes = {};
  const nameOf = (param: string) =>
    typescript
      ? param
          .replace(/@\w+\([^)]*\)\s*/g, '')
          .split(/[?:=]/)[0]
          .trim()
      : (param.split('=')[0].trim().split(/\s+/).pop() ?? '');
  const bodyParam =
    params.find((param) => /@Body\(|\[FromBody\]/.test(param)) ??
    params.find((param) => /^(?:body|dto|input)$/i.test(nameOf(param)));
  const request = bodyParam
    ? typescript
      ? tsParamType(bodyParam)
      : csParamType(bodyParam)
    : undefined;
  if (known(request)) result.request = known(request);
  if (typescript) {
    const returned = /^\s*:\s*([^{=]+?)\s*(?:\{|=>|$)/.exec(parts.after)?.[1];
    if (known(returned)) result.response = known(returned);
  } else {
    // `public async Task<Invoice> Get` → the last type before the name.
    const words =
      parts.before.trim().match(/[\w.]+(?:<[^()]*>)?(?:\[\])?\??/g) ?? [];
    const returned = words.length >= 2 ? words[words.length - 2] : undefined;
    if (known(returned)) result.response = known(returned);
  }
  return result;
}
