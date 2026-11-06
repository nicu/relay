// A plugin's forms (docs/plugins.md › Forms): a command that needs more
// returns `{ asks }`, the fields it wants, as `issue.move` does. Relay draws
// its own dialog from them and runs the command again with the answers;
// asks that come back again carry the plugin's validation errors. A caller
// without a window (MCP, automation) gets the same asks and answers them
// itself. `pluginAsksOf` keeps only that shape: nothing else reaches a view.

/** The kinds of field a form may ask for. */
export const PLUGIN_FIELD_TYPES = [
  'text',
  'multiline',
  'choice',
  'toggle',
  'date',
  'issue',
  'person',
] as const;

export type PluginFieldType = (typeof PLUGIN_FIELD_TYPES)[number];

interface FieldBase {
  /** The answer's key: a camelCase word. */
  key: string;
  label: string;
  /** It must have an answer (a toggle always has one). */
  required?: boolean;
  /** Said under it, quietly. */
  hint?: string;
}

export type PluginFormField =
  | (FieldBase & {
      type: 'text' | 'multiline';
      placeholder?: string;
      default?: string;
    })
  | (FieldBase & {
      type: 'choice';
      options: { value: string; label: string }[];
      default?: string;
    })
  | (FieldBase & { type: 'toggle'; default?: boolean })
  /** YYYY-MM-DD. */
  | (FieldBase & { type: 'date'; default?: string })
  /** An issue key, picked from the app's issues. */
  | (FieldBase & { type: 'issue'; default?: string })
  /** A person's account id, picked from the people the app knows or Jira's. */
  | (FieldBase & { type: 'person'; default?: string });

/** What a command asks for before it does anything. */
export interface PluginAsks {
  /** The dialog's title: "Snooze PAY-12". */
  title: string;
  /** Its primary button: "Snooze". */
  submit: string;
  fields: PluginFormField[];
  /** Why an answer was refused, by field key (the plugin's validation). */
  errors: Record<string, string>;
  /** Why the whole form was refused. */
  error?: string;
}

/** An answer as the command gets it: text, a date, a key or an id; a toggle's. */
export type PluginAnswer = string | boolean;
export type PluginAnswers = Record<string, PluginAnswer>;

const MAX_FIELDS = 20;
const MAX_OPTIONS = 100;
const MAX_ANSWER = 10_000;
const KEY = /^[a-z][a-zA-Z0-9]*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$|^D-\d+$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function line(value: unknown, max = 200): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

function fieldOf(raw: unknown): PluginFormField | null {
  if (!isRecord(raw)) return null;
  const key = line(raw.key, 40);
  const label = line(raw.label, 80);
  const type = raw.type as PluginFieldType;
  if (!key || !KEY.test(key) || !label) return null;
  if (!PLUGIN_FIELD_TYPES.includes(type)) return null;
  const hint = line(raw.hint);
  const base: FieldBase = {
    key,
    label,
    ...(raw.required === true && type !== 'toggle' ? { required: true } : {}),
    ...(hint ? { hint } : {}),
  };
  const text = (value: unknown) =>
    typeof value === 'string' ? value.slice(0, MAX_ANSWER) : undefined;
  switch (type) {
    case 'text':
    case 'multiline': {
      const placeholder = line(raw.placeholder);
      const fallback = text(raw.default);
      return {
        ...base,
        type,
        ...(placeholder ? { placeholder } : {}),
        ...(fallback === undefined ? {} : { default: fallback }),
      };
    }
    case 'choice': {
      const options = (Array.isArray(raw.options) ? raw.options : [])
        .slice(0, MAX_OPTIONS)
        .flatMap((option) => {
          if (!isRecord(option)) return [];
          const value = line(option.value, 200);
          const label = line(option.label) ?? value;
          return value && label ? [{ value, label }] : [];
        });
      if (options.length === 0) return null;
      const fallback = options.find((o) => o.value === raw.default)?.value;
      return {
        ...base,
        type,
        options,
        ...(fallback === undefined ? {} : { default: fallback }),
      };
    }
    case 'toggle':
      return {
        ...base,
        type,
        ...(typeof raw.default === 'boolean' ? { default: raw.default } : {}),
      };
    case 'date': {
      const fallback = line(raw.default, 10);
      return {
        ...base,
        type,
        ...(fallback && DATE.test(fallback) ? { default: fallback } : {}),
      };
    }
    case 'issue': {
      const fallback = line(raw.default, 40);
      return {
        ...base,
        type,
        ...(fallback && ISSUE_KEY.test(fallback) ? { default: fallback } : {}),
      };
    }
    case 'person': {
      const fallback = line(raw.default, 200);
      return { ...base, type, ...(fallback ? { default: fallback } : {}) };
    }
  }
}

/**
 * The asks a command returned (`{ asks: { … } }`), kept to their shape, or
 * null when it asks nothing: what it returned is its result.
 */
export function pluginAsksOf(value: unknown): PluginAsks | null {
  if (!isRecord(value) || !isRecord(value.asks)) return null;
  const raw = value.asks;
  const keys = new Set<string>();
  const fields = (Array.isArray(raw.fields) ? raw.fields : [])
    .slice(0, MAX_FIELDS)
    .map(fieldOf)
    .filter((field): field is PluginFormField => {
      if (!field || keys.has(field.key)) return false;
      keys.add(field.key);
      return true;
    });
  if (fields.length === 0) return null;
  const errors: Record<string, string> = {};
  if (isRecord(raw.errors)) {
    for (const [key, why] of Object.entries(raw.errors)) {
      const text = line(why);
      if (keys.has(key) && text) errors[key] = text;
    }
  }
  const error = line(raw.error);
  return {
    title: line(raw.title, 120) ?? 'A few details',
    submit: line(raw.submit, 40) ?? 'Continue',
    fields,
    errors,
    ...(error ? { error } : {}),
  };
}

/** Each field's starting answer: what was typed before, else its default. */
export function pluginFormValues(
  fields: readonly PluginFormField[],
  answers?: PluginAnswers,
): PluginAnswers {
  const values: PluginAnswers = {};
  for (const field of fields) {
    const given = answers?.[field.key];
    if (field.type === 'toggle')
      values[field.key] =
        typeof given === 'boolean' ? given : (field.default ?? false);
    else
      values[field.key] =
        typeof given === 'string' ? given : (field.default ?? '');
  }
  return values;
}

/**
 * The answers to send, kept to the fields asked (text cut, a choice one of
 * its options), and what's wrong with them before the plugin sees them: a
 * required field left empty, a date that isn't one. Errors by field key.
 */
export function checkPluginAnswers(
  fields: readonly PluginFormField[],
  given: unknown,
): { answers: PluginAnswers; errors: Record<string, string> } {
  const raw = isRecord(given) ? given : {};
  const answers: PluginAnswers = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const value = raw[field.key];
    if (field.type === 'toggle') {
      answers[field.key] = value === true;
      continue;
    }
    const text =
      typeof value === 'string' ? value.slice(0, MAX_ANSWER).trim() : '';
    if (!text) {
      if (field.required) errors[field.key] = `${field.label} is required.`;
      answers[field.key] = '';
      continue;
    }
    if (field.type === 'date' && !DATE.test(text))
      errors[field.key] = `${field.label} is a date.`;
    else if (field.type === 'issue' && !ISSUE_KEY.test(text))
      errors[field.key] = `${field.label} is an issue key.`;
    else if (
      field.type === 'choice' &&
      !field.options.some((option) => option.value === text)
    )
      errors[field.key] = `${field.label} has no choice ${text}.`;
    answers[field.key] = text;
  }
  return { answers, errors };
}
