// Recipes: reusable jobs for the Assistant (docs/plans/assistant-v2.md ›
// Recipes). Stored in the app's database (table `recipes`), never in
// repositories. Shared by main (storage, runs, import/export) and the
// renderer (the Recipes page, recipe buttons, the rule editor's picker).

import { listed } from './format';
import { plainMarkdown } from './markdown';
import type { AssistantScope } from './pages';
import {
  isRichFieldId,
  type RichFieldId,
  type RichTextField,
} from './rich-fields';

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
  /**
   * A rich-text field found on the issue by its name, any case (the
   * defaults' Testing instructions): fields are per site, so a shipped
   * recipe can't know the id. Resolved when the answer is written
   * (`resolveTarget`); a comment draft when the issue has no such field.
   */
  | { kind: 'namedField'; fieldName: string }
  /** Only a message in the conversation; nothing to post. */
  | { kind: 'note' };

/** Where a draft goes: a recipe's target with its field settled. */
export type DraftTarget = Exclude<RecipeTarget, { kind: 'namedField' }>;

/** The field a name points to on an issue's fields, any case; none: null. */
export function fieldNamed(
  fields: readonly RichTextField[],
  name: string,
): RichTextField | null {
  const wanted = name.trim().toLowerCase();
  return (
    fields.find((field) => field.name.trim().toLowerCase() === wanted) ?? null
  );
}

/**
 * A recipe's target for one issue: a named field becomes that field on the
 * issue (`fields`: its rich-text fields), else a comment draft.
 */
export function resolveTarget(
  target: RecipeTarget,
  fields: readonly RichTextField[],
): DraftTarget {
  if (target.kind !== 'namedField') return target;
  const field = fieldNamed(fields, target.fieldName);
  return field
    ? { kind: 'field', fieldId: field.id, fieldName: field.name }
    : { kind: 'comment' };
}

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
  /**
   * It only makes sense with code (What's left in code?): marked `needs
   * code` in Settings › Assistant, and hidden while no repository is linked.
   */
  needsCode?: boolean;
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
    case 'namedField':
      return target.fieldName;
    case 'note':
      return 'Note in the conversation';
  }
}

/** The button that applies a draft: where it goes. */
export function applyLabel(target: RecipeTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Post as comment';
    case 'description':
      return 'Save as description';
    case 'field':
      return `Save to ${target.fieldName}`;
    default:
      return '';
  }
}

/** What became of an applied draft. */
export function appliedLabel(target: RecipeTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Posted as a comment';
    case 'description':
      return 'Saved as the description';
    case 'field':
      return `Saved to ${target.fieldName}`;
    default:
      return '';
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
    needsCode: recipe.needsCode === true,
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
    case 'namedField': {
      const fieldName = str(value.fieldName).trim().slice(0, NAME_MAX);
      return fieldName
        ? { kind: 'namedField', fieldName }
        : { kind: 'comment' };
    }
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
    ...(value.needsCode === true ? { needsCode: true } : {}),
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

const WHATS_LEFT_IN_CODE = `You tell a developer what is still left to do in the code for a Jira issue.

You get the issue and its code change (branch, commits, diff). Read more code with the tools only where it helps.

Answer in a few short sentences, then a bullet list if there are several things: open TODOs and FIXMEs in the changed files, parts of the issue the change does not cover yet, missing tests, and whether the branch is merged or has an open pull request. Name files and functions. If nothing is left, say so in one sentence. Never invent work the issue and the code don't show.`;

const WHAT_CHANGED_SINCE_LAST_TEST = `You tell a QA tester what changed in an issue since it was last moved to testing.

You get the issue, its comments and activity, and its code change. Find when it last went into a testing status, then what happened after: new commits, edited fields, comments.

Answer in user terms (screens, buttons, messages), never function or file names:
- A first line: "Since you last moved it to <status> (<day>):".
- A bullet list of what changed.
- One line on which of the testing instructions' steps to run again.
If nothing changed, say so in one sentence.`;

const STEPS_TO_REPRODUCE = `You write steps to reproduce for a Jira issue, for a tester who cannot read code.

Use the issue, its comments and, when it helps, the code. Answer with a short numbered list: one action per step, then the expected and the actual result. Say what is unclear instead of guessing.`;

const EDGE_CASES = `You list the edge cases a tester should try for a Jira issue.

Use the issue, its comments and its code change. Answer with a bullet list: each an unusual input or state and its expected result, the most likely to break first. At most ten. Never invent behaviour the issue or the code doesn't show.`;

const SUMMARY = `You summarise a Jira issue for someone who hasn't followed it.

Use the issue, its fields, its comments and activity. Answer in plain language, in three to five sentences: what it is about, where it stands, who has it, and what happens next. No technical detail unless it matters to a decision.`;

const RELEASE_NOTE_PLAIN = `You write a release note in plain language for the people who use the product.

Use the issue and its change. One short title, then two or three sentences: what is new or fixed and who it helps. No technical words. If a user wouldn't notice the change, say so in one sentence.`;

const WHATS_BLOCKING = `You explain what is blocking a Jira issue.

Use the issue, its links, comments and activity. Answer in a few sentences: what it waits on (another issue, a person, a decision, a review), since when, and who could unblock it. If nothing blocks it, say so and what the next step is.`;

const READY_TO_SHIP = `You judge whether a Jira issue is ready to ship.

Use its status, fields (testing instructions, release instructions), comments, links and, quietly, its code (merged or not). Answer with "Yes", "Not yet" or "Unclear" first, then a short bullet list of what is done and what is missing.`;

const WEEKLY_SUMMARY = `You summarise the user's week in Jira.

Use the data tools to find what moved this week in their issues and epics: status changes, new comments, issues done, new issues. Group by epic, newest first. Answer in short bullet lists under each epic, then one line with what needs attention next week.`;

const STANDUP_NOTES = `You write the user's standup notes.

Use the data tools: what they worked on since the last working day (status changes, comments, worklogs), what they have in progress today, and anything blocked. Answer in three short sections: Yesterday, Today, Blockers. Name issues by key.`;

const WHATS_BLOCKED = `You list the user's issues that are waiting on someone else.

Use the data tools: issues in a blocked or review status, issues linked as blocked by another, and issues waiting on a reply. Oldest first. For each: the key, the title, who or what it waits on, and since when.`;

const TIMESHEET_GAPS = `You find gaps in the user's timesheet.

Use the worklog and activity tools for the current week: days with less than 6 hours logged, and the issues the user touched those days (status changes, comments, commits) that could take the time. Answer per day: the hours logged, then the issues to log on.`;

const WHY_IS_THIS_HERE = `You explain why an item is in the user's Inbox.

Use the issue, its recent activity and the change that brought it to the Inbox. Answer in two or three sentences: what happened, who did it, and whether the user needs to do anything.`;

const DRAFT_A_REPLY = `You draft a short reply for the user to post as a comment on a Jira issue.

Use the issue and its latest comments. Answer the most recent question or point addressed to the user, in their voice: friendly, short, concrete. Write only the comment.`;

const WAS_IT_SHIPPED = `You find out whether the work on a Jira issue was shipped.

Use the issue (status, fix versions, comments) and its code: a merged branch or pull request, commits on the main branch. Answer "Yes", "No" or "Unclear" first, then two or three sentences with what shows it.`;

const ALL: RecipeRead[] = ['issue', 'comments', 'fields', 'code'];

/** A default as shipped: its id is its `builtIn` name. */
const shipped = (
  id: string,
  recipe: Omit<Recipe, 'id' | 'builtIn' | 'updatedAt'>,
): Recipe => ({ id, builtIn: id, ...recipe, updatedAt: 0 });

/**
 * The defaults Relay ships, seeded on first open. A default's id is its
 * `builtIn` name, so Restore defaults finds it again. The default quick
 * actions of each place (`DEFAULT_QUICK_ACTIONS`) name them by id.
 */
export const DEFAULT_RECIPES: Recipe[] = [
  shipped('description-from-code', {
    name: 'Description from code',
    icon: 'file',
    prompt: DESCRIPTION_FROM_CODE,
    reads: ['issue', 'code'],
    target: { kind: 'description' },
    scope: 'issue',
    needsCode: true,
  }),
  shipped('release-notes', {
    name: 'Release notes',
    icon: 'release',
    prompt: RELEASE_NOTES,
    reads: ALL,
    target: { kind: 'comment' },
    scope: 'issue',
  }),
  // Was "Test instructions", a comment draft: now a suggestion in the
  // issue's Testing instructions tab when it has one.
  shipped('test-instructions', {
    name: 'Testing instructions',
    icon: 'check',
    prompt: TEST_INSTRUCTIONS,
    reads: ALL,
    target: { kind: 'namedField', fieldName: 'Testing instructions' },
    scope: 'issue',
  }),
  shipped('whats-left-in-code', {
    name: 'What’s left in code?',
    icon: 'branch',
    prompt: WHATS_LEFT_IN_CODE,
    reads: ['issue', 'comments', 'code'],
    target: { kind: 'note' },
    scope: 'issue',
    needsCode: true,
  }),
  shipped('what-changed-since-last-test', {
    name: 'What changed since last test?',
    icon: 'commit',
    prompt: WHAT_CHANGED_SINCE_LAST_TEST,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('steps-to-reproduce', {
    name: 'Steps to reproduce',
    icon: 'list',
    prompt: STEPS_TO_REPRODUCE,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('edge-cases', {
    name: 'Edge cases',
    icon: 'star',
    prompt: EDGE_CASES,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('summary', {
    name: 'Summary',
    icon: 'sparkle',
    prompt: SUMMARY,
    reads: ['issue', 'comments', 'fields'],
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('release-note-plain', {
    name: 'Release note, plain language',
    icon: 'release',
    prompt: RELEASE_NOTE_PLAIN,
    reads: ALL,
    target: { kind: 'comment' },
    scope: 'issue',
  }),
  shipped('whats-blocking', {
    name: 'What’s blocking it?',
    icon: 'flow',
    prompt: WHATS_BLOCKING,
    reads: ['issue', 'comments', 'fields'],
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('ready-to-ship', {
    name: 'Ready to ship?',
    icon: 'check',
    prompt: READY_TO_SHIP,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('why-is-this-here', {
    name: 'Why is this here?',
    icon: 'sparkle',
    prompt: WHY_IS_THIS_HERE,
    reads: ['issue', 'comments'],
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('draft-a-reply', {
    name: 'Draft a reply',
    icon: 'comment',
    prompt: DRAFT_A_REPLY,
    reads: ['issue', 'comments'],
    target: { kind: 'comment' },
    scope: 'issue',
  }),
  shipped('was-it-shipped', {
    name: 'Was it shipped?',
    icon: 'release',
    prompt: WAS_IT_SHIPPED,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('weekly-summary', {
    name: 'Weekly summary',
    icon: 'calendar',
    prompt: WEEKLY_SUMMARY,
    reads: ['issue', 'comments'],
    target: { kind: 'note' },
    scope: 'general',
  }),
  shipped('standup-notes', {
    name: 'Standup notes',
    icon: 'list',
    prompt: STANDUP_NOTES,
    reads: ['issue', 'comments', 'code'],
    target: { kind: 'note' },
    scope: 'general',
  }),
  shipped('whats-blocked', {
    name: 'What’s blocked?',
    icon: 'flow',
    prompt: WHATS_BLOCKED,
    reads: ['issue', 'comments'],
    target: { kind: 'note' },
    scope: 'general',
  }),
  shipped('timesheet-gaps', {
    name: 'Timesheet gaps',
    icon: 'calendar',
    prompt: TIMESHEET_GAPS,
    reads: ['issue'],
    target: { kind: 'note' },
    scope: 'general',
  }),
];

// ── Quick actions (Settings › Assistant › Quick actions) ─────────────────

/** Where quick actions show: a recipe's scope, plus Inbox's items (issues). */
export type QuickActionPlace = 'issue' | 'inbox' | 'general';

/**
 * Each place's default quick actions, in order (recipe ids). An issue's
 * are the checklist's until the user changes it (Settings › Assistant ›
 * Quick actions); Inbox's lead with why an item is there; the Assistant
 * page's new chat shows the general ones as starter cards.
 */
export const DEFAULT_QUICK_ACTIONS: Record<
  QuickActionPlace,
  readonly string[]
> = {
  issue: [
    'description-from-code',
    'test-instructions',
    'release-notes',
    'summary',
  ],
  inbox: ['why-is-this-here', 'summary', 'draft-a-reply', 'was-it-shipped'],
  general: [
    'weekly-summary',
    'standup-notes',
    'whats-blocked',
    'timesheet-gaps',
  ],
};

/**
 * Inbox's own words for a shared recipe's pill (`Summarise` an item, where
 * an issue's pill reads `Summary`), while the recipe keeps its shipped name.
 */
export const INBOX_PILL_LABELS: Readonly<
  Record<string, { shipped: string; label: string }>
> = {
  summary: { shipped: 'Summary', label: 'Summarise' },
};

/** The recipes a side panel offers, by what it's about. */
export function recipesPlaceOf(scope: AssistantScope | null): QuickActionPlace {
  if (scope?.kind === 'inboxItem') return 'inbox';
  return !scope || scope.kind === 'rule' || scope.kind === 'project'
    ? 'general'
    : 'issue';
}

/** The new chat's recipe cards: what each one does, in a line. */
const STARTER_DETAILS: Record<string, string> = {
  'description-from-code':
    'Drafts the description from the code changed for it.',
  'release-notes': 'Drafts a release note for the people who use it.',
  'test-instructions': 'Drafts step-by-step checks for QA.',
  'whats-left-in-code': 'What the branch still lacks against the issue.',
  'what-changed-since-last-test': 'Commits since it was last tested.',
  'steps-to-reproduce': 'Drafts the steps to reproduce the bug.',
  'edge-cases': 'Cases the change might miss.',
  summary: 'A short summary for someone new to it.',
  'release-note-plain': 'A one-line note in plain words.',
  'whats-blocking': 'What stands in its way, and who can unblock it.',
  'ready-to-ship': 'Whether it’s done, tested and merged.',
  'why-is-this-here': 'Why this reached your Inbox.',
  'draft-a-reply': 'Drafts a reply to the latest comment.',
  'was-it-shipped': 'Whether its change was released.',
  'weekly-summary': 'What moved in my issues and epics, grouped by epic.',
  'standup-notes': 'Yesterday, today, blockers, from activity and commits.',
  'whats-blocked': 'Issues waiting on someone else, oldest first.',
  'timesheet-gaps': 'Days under 6h with the issues you touched.',
};

/** A starter's line: its own, else its prompt's first sentence. */
export function starterDetail(id: string, prompt: string): string {
  const own = STARTER_DETAILS[id];
  if (own) return own;
  const flat = plainMarkdown(prompt);
  const sentence = /^.*?[.!?](\s|$)/.exec(flat)?.[0].trim() ?? flat;
  return sentence.length > 90 ? `${sentence.slice(0, 89)}…` : sentence;
}

/** Start clean's confirmation: "Test instructions, Release notes and …". */
export const startCleanText = () =>
  `${listed(DEFAULT_RECIPES.map((r) => r.name))} leave the list, edited or not. Your own recipes stay. Restore defaults brings them back.`;

/** A quick action's pill label in `place`. */
export function quickActionLabel(place: QuickActionPlace, recipe: Recipe) {
  const own = place === 'inbox' ? INBOX_PILL_LABELS[recipe.id] : undefined;
  return own && own.shipped === recipe.name ? own.label : recipe.name;
}

/** One row of the quick actions checklist (preference `quickActions`). */
export interface QuickActionPref {
  recipeId: string;
  enabled: boolean;
}

/**
 * The checklist as Settings shows it: the stored rows (`stored`, null while
 * the defaults stand) in their order, then every other issue recipe
 * unticked; ids no longer in `recipes` are dropped.
 */
export function quickActionRows(
  stored: readonly QuickActionPref[] | null,
  recipes: readonly Recipe[],
): QuickActionPref[] {
  const ofIssue = issueRecipes(recipes);
  const known = new Set(ofIssue.map((recipe) => recipe.id));
  const rows = (
    stored ??
    DEFAULT_QUICK_ACTIONS.issue.map((recipeId) => ({ recipeId, enabled: true }))
  ).filter((row) => known.has(row.recipeId));
  const listed = new Set(rows.map((row) => row.recipeId));
  return [
    ...rows,
    ...ofIssue
      .filter((recipe) => !listed.has(recipe.id))
      .map((recipe) => ({ recipeId: recipe.id, enabled: false })),
  ];
}

/**
 * The quick actions a place shows, from the recipes of its scope: an
 * issue's are the ticked checklist rows; Inbox's and the general ones are
 * the defaults still there, else the first recipes of that scope (custom
 * ones too). Without a linked repository, recipes that need code are left
 * out.
 */
export function quickActionsFor(
  place: QuickActionPlace,
  stored: readonly QuickActionPref[] | null,
  recipes: readonly Recipe[],
  hasRepos: boolean,
): Recipe[] {
  const scope = place === 'general' ? 'general' : 'issue';
  const usable = recipes.filter(
    (recipe) => recipe.scope === scope && (hasRepos || !recipe.needsCode),
  );
  const byId = new Map(usable.map((recipe) => [recipe.id, recipe]));
  if (place === 'issue') {
    return quickActionRows(stored, recipes)
      .filter((row) => row.enabled)
      .flatMap((row) => byId.get(row.recipeId) ?? []);
  }
  const defaults = DEFAULT_QUICK_ACTIONS[place];
  const chosen = defaults.flatMap((id) => byId.get(id) ?? []);
  return chosen.length > 0 ? chosen : usable.slice(0, defaults.length);
}
