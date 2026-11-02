// Small decisions about the Assistant's turns, the same for main, a plugin
// and the renderer: what a new chat is called, what writes to a field, and
// what reads code.

import type { RepoChoice, TurnOrigin } from './assistant';
import type { ConversationScope } from './conversations';
import type { FieldTarget } from './field-suggestions';
import type { DraftTarget, Recipe } from './recipes';
import type { RichTextField } from './rich-fields';

/** A title from the first words asked. */
export function titleFrom(text: string) {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 60 ? `${flat.slice(0, 60).trimEnd()}…` : flat;
}

/** A general conversation's title from its scope. */
export function scopeTitle(scope: ConversationScope | undefined): string {
  if (scope && 'since' in scope && scope.since === 'week') {
    return `${scopeTitle({ ...scope, since: undefined })} · This week`;
  }
  switch (scope?.kind) {
    case 'issues':
      return `Issues ${scope.keys.join(', ')}`;
    case 'epic':
      return `Epic ${scope.key}`;
    case 'myWork':
      return 'My work';
    case 'sprint':
      return scope.name ?? 'Open sprint';
    case 'jql':
      return titleFrom(`JQL: ${scope.jql}`);
    case 'rule':
      return 'About a rule';
    default:
      return 'New conversation';
  }
}

/** Whether a draft target writes to this field. */
export function writesTo(target: DraftTarget, field: FieldTarget) {
  return field === 'description'
    ? target.kind === 'description'
    : target.kind === 'field' && target.fieldId === field;
}

/** Where a field's text goes, on the issue's fields; null: no such field. */
export function fieldTarget(
  field: FieldTarget,
  fields: readonly RichTextField[],
): DraftTarget | null {
  if (field === 'description') return { kind: 'description' };
  const found = fields.find((f) => f.id === field);
  return found
    ? { kind: 'field', fieldId: found.id, fieldName: found.name }
    : null;
}

/** Whether a recipe reads code (or only makes sense with it). */
export const recipeReadsCode = (recipe: Recipe) =>
  recipe.reads.includes('code') || recipe.needsCode === true;

/** Whether a conversation's repositories were answered "without code". */
export const withoutCode = (repos: RepoChoice) =>
  Array.isArray(repos) && repos.length === 0;

/** The same asker: the user, or the same rule. */
export const sameOrigin = (a: TurnOrigin, b: TurnOrigin) =>
  a.kind === b.kind &&
  (a.kind === 'app' || (b.kind !== 'app' && a.ruleId === b.ruleId));

/**
 * Model calls a turn may make, the last one without tools: a recipe reads
 * code for a while (Testing instructions, Description from code); a
 * question mostly needs a few reads, fewer still with no code to read.
 */
export const stepLimit = (recipe: boolean, code: boolean) =>
  recipe ? 12 : code ? 8 : 5;
