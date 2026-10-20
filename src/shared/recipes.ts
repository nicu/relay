// Recipes: reusable jobs for the Assistant (docs/plans/assistant-v2.md ›
// Recipes). Stored in the app's database (table `recipes`), never in
// repositories. Shared by main (storage, runs, import/export) and the
// renderer (the Recipes page, recipe buttons, the rule editor's picker).

import { isRichFieldId, type RichFieldId } from './rich-fields';

/** What a recipe gives the model besides its prompt. */
export type RecipeRead = 'issue' | 'comments' | 'fields' | 'code';

/** Where a recipe's result goes. */
export type RecipeTarget =
  /** A draft to post as a comment on the issue. */
  | { kind: 'comment' }
  /** A draft to save as the issue's description. */
  | { kind: 'description' }
  /** A draft to save into a rich-text field (Testing instructions…). */
  | { kind: 'field'; fieldId: RichFieldId; fieldName: string }
  /** Only a message in the conversation; nothing to post. */
  | { kind: 'note' };

/** One issue, or general (a scope: epic, My work, sprint, JQL…). */
export type RecipeScope = 'issue' | 'general';

export interface Recipe {
  /** Made by the caller (`recipe-…`); a built-in keeps its own id. */
  id: string;
  name: string;
  /** An `Icon` primitive name (`RECIPE_ICONS`). */
  icon: string;
  /** What the model is asked to do: Markdown, the recipe's instructions. */
  prompt: string;
  reads: RecipeRead[];
  target: RecipeTarget;
  scope: RecipeScope;
  /** Set on recipes Relay ships: which default it is, for Restore defaults. */
  builtIn?: string;
  /** Epoch ms of the last change. */
  updatedAt: number;
}

/** The file Export writes and Import reads (like rules' `RulesFile`). */
export interface RecipesFile {
  app: 'relay';
  kind: 'recipes';
  version: 1;
  exportedAt: string;
  recipes: Recipe[];
}

/** One recipe of an import file, against the current list. */
export interface RecipesImportEntry {
  recipe: Recipe;
  /**
   * `unchanged`: the same content is already here (shown, not tickable);
   * `replaces`: same id, other content; `new`.
   */
  state: 'new' | 'replaces' | 'unchanged';
}

export interface RecipesImportPreview {
  fileName: string;
  entries: RecipesImportEntry[];
}

/** Icons a recipe can carry: `Icon` primitive names. The first is the default. */
export const RECIPE_ICONS = [
  'sparkle',
  'check',
  'release',
  'file',
  'comment',
  'pencil',
  'list',
  'branch',
  'commit',
  'star',
  'calendar',
  'flow',
] as const;

export const READ_LABELS: Record<RecipeRead, string> = {
  issue: 'The issue',
  comments: 'Comments',
  fields: 'Rich-text fields',
  code: 'Code',
};

export const RECIPE_READS: RecipeRead[] = [
  'issue',
  'comments',
  'fields',
  'code',
];

export const SCOPE_LABELS: Record<RecipeScope, string> = {
  issue: 'One issue',
  general: 'General',
};

/** Where a recipe's result goes, in a few words: "a comment draft". */
export function targetLabel(target: RecipeTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Comment draft';
    case 'description':
      return 'Description';
    case 'field':
      return target.fieldName || target.fieldId;
    case 'note':
      return 'Note in the conversation';
  }
}

export const newRecipeId = () => `recipe-${crypto.randomUUID()}`;

/** A new recipe as the editor starts it. */
export function blankRecipe(now = Date.now()): Recipe {
  return {
    id: newRecipeId(),
    name: 'New recipe',
    icon: RECIPE_ICONS[0],
    prompt: '',
    reads: ['issue', 'comments'],
    target: { kind: 'comment' },
    scope: 'issue',
    updatedAt: now,
  };
}

/** The recipes an issue offers (buttons, menus, ⌘K, quick starts), in list order. */
export const issueRecipes = (recipes: readonly Recipe[]) =>
  recipes.filter((recipe) => recipe.scope === 'issue');

/**
 * What a recipe does, without its id, default marker or time: two recipes
 * with the same content are the same recipe (an import's `unchanged`).
 */
export function recipeContent(recipe: Recipe): string {
  return JSON.stringify({
    name: recipe.name,
    icon: recipe.icon,
    prompt: recipe.prompt,
    reads: [...recipe.reads].sort(),
    target: recipe.target,
    scope: recipe.scope,
  });
}

// ── Normalising untrusted input (stored JSON, imported files, IPC) ──────

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;

function target(value: unknown): RecipeTarget {
  if (!isObject(value)) return { kind: 'comment' };
  switch (value.kind) {
    case 'description':
    case 'note':
      return { kind: value.kind };
    case 'field':
      return isRichFieldId(value.fieldId)
        ? {
            kind: 'field',
            fieldId: value.fieldId,
            fieldName: str(value.fieldName, value.fieldId),
          }
        : { kind: 'comment' };
    default:
      return { kind: 'comment' };
  }
}

/** Longest recipe name kept. */
const NAME_MAX = 120;
/** Longest prompt kept: it goes to the model on every run. */
const PROMPT_MAX = 50_000;
/** Most recipes one imported file may hold. */
const FILE_MAX = 200;
const RECIPE_ID = /^[\w-]{1,100}$/;

/** A recipe from untrusted input; null when its id is missing or malformed. Unknown parts are dropped, long ones cut. */
export function normalizeRecipe(value: unknown): Recipe | null {
  if (!isObject(value)) return null;
  const id = str(value.id).trim();
  if (!RECIPE_ID.test(id)) return null;
  const reads = Array.isArray(value.reads)
    ? RECIPE_READS.filter((read) => (value.reads as unknown[]).includes(read))
    : ['issue' as const];
  const icon = str(value.icon);
  const builtIn = str(value.builtIn) || undefined;
  return {
    id,
    name: str(value.name).trim().slice(0, NAME_MAX) || 'Untitled recipe',
    icon: (RECIPE_ICONS as readonly string[]).includes(icon)
      ? icon
      : RECIPE_ICONS[0],
    prompt: str(value.prompt).slice(0, PROMPT_MAX),
    reads,
    target: target(value.target),
    scope: value.scope === 'general' ? 'general' : 'issue',
    ...(builtIn ? { builtIn } : {}),
    updatedAt:
      typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : 0,
  };
}

export function toRecipesFile(
  recipes: Recipe[],
  now = new Date(),
): RecipesFile {
  return {
    app: 'relay',
    kind: 'recipes',
    version: 1,
    exportedAt: now.toISOString(),
    recipes,
  };
}

/** The recipes in an imported file; throws with a readable reason when it isn't one. */
export function parseRecipesFile(text: string): Recipe[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const recipes = Array.isArray(parsed)
    ? parsed
    : isObject(parsed) && Array.isArray(parsed.recipes)
      ? parsed.recipes
      : null;
  if (!recipes) throw new Error('The file has no recipes in it.');
  if (recipes.length > FILE_MAX)
    throw new Error(`The file has more than ${FILE_MAX} recipes.`);
  return recipes
    .map(normalizeRecipe)
    .filter((recipe): recipe is Recipe => recipe !== null);
}

// ── Defaults ─────────────────────────────────────────────────────────────

const TEST_INSTRUCTIONS = `You write test instructions for a QA tester who cannot read code.

You get a Jira issue and the code change made for it. Use the tools to read more code only when the change is unclear (at most a few files). Then write the instructions.

Rules:
- Describe only what the change really does. Never invent screens, fields, buttons or behaviour that the issue or the code does not show. If something is unclear, say so under "Open questions".
- Use the words a user sees (screen names, button labels, messages), not function, class or file names.
- Be short and concrete. One action per step.

Answer in Markdown with exactly these sections, in this order:

## What changed
One to three sentences, in user terms.

## Preconditions
A bullet list: accounts, data, settings or feature flags needed before starting.

## Steps
A numbered list. After each step that shows a result, add a line "Expected: …".

## Edge cases
A bullet list of unusual inputs or states to try, each with its expected result.

## Regressions to check
A bullet list of nearby features the change could break.

## Open questions
A bullet list, or "None".`;

const RELEASE_NOTES = `You write a release note for the people who use the product, not for developers.

You get a Jira issue and the code change made for it. Use the tools to read more code only when the change is unclear.

Rules:
- Describe only what the change really does for a user. Never invent features, screens or behaviour that the issue or the code does not show.
- Use the words a user sees (screen names, button labels, messages), not function, class or file names.
- Leave out internal work (refactoring, tests, build changes) unless a user notices it.

Answer in Markdown:

**One-line title in plain words**

Two to four sentences: what is new or fixed, who it is for, and how to use it. Add a short bullet list only when there are several separate changes. If the change has nothing a user would notice, say so in one sentence.`;

const DESCRIPTION_FROM_CODE = `You write a Jira issue description from the code change made for it, for teammates who did not write the code.

You get the issue as it is now and its code change. Use the tools to read more code only when the change is unclear.

Rules:
- Describe only what the code really does. Never invent behaviour the code does not show; say what is unclear under "Open questions".
- Keep what the current description already says that is still true.
- Be short and concrete.

Answer in Markdown with exactly these sections, in this order:

## Summary
One to three sentences: the problem and what the change does about it.

## Changes
A bullet list of what changed, in user terms first, then notable technical points.

## How to try it
A short numbered list.

## Open questions
A bullet list, or "None".`;

/**
 * The defaults Relay ships, seeded on first open. A default's id is its
 * `builtIn` name, so Restore defaults finds it again.
 */
export const DEFAULT_RECIPES: Recipe[] = [
  {
    id: 'test-instructions',
    builtIn: 'test-instructions',
    name: 'Test instructions',
    icon: 'check',
    prompt: TEST_INSTRUCTIONS,
    reads: ['issue', 'comments', 'fields', 'code'],
    target: { kind: 'comment' },
    scope: 'issue',
    updatedAt: 0,
  },
  {
    id: 'release-notes',
    builtIn: 'release-notes',
    name: 'Release notes',
    icon: 'release',
    prompt: RELEASE_NOTES,
    reads: ['issue', 'comments', 'fields', 'code'],
    target: { kind: 'comment' },
    scope: 'issue',
    updatedAt: 0,
  },
  {
    id: 'description-from-code',
    builtIn: 'description-from-code',
    name: 'Description from code',
    icon: 'file',
    prompt: DESCRIPTION_FROM_CODE,
    reads: ['issue', 'code'],
    target: { kind: 'description' },
    scope: 'issue',
    updatedAt: 0,
  },
];
