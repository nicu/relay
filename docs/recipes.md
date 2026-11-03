# Recipes

A recipe is a reusable job for the Assistant (docs/assistant.md): what it is asked to do, what it reads, and where its answer goes. Recipes live in the app's database, never in repositories, and travel between machines as JSON files.

## Model (`src/shared/recipes.ts`)

| Part        | What                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`      | Shown on buttons, menus, ⌘K and the list                                                                                                                                                                                       |
| `icon`      | An `Icon` primitive name from `RECIPE_ICONS`                                                                                                                                                                                   |
| `prompt`    | The instructions, in Markdown: the system prompt of a run                                                                                                                                                                      |
| `reads`     | Any of `issue`, `comments`, `fields` (the issue's rich-text fields), `code` (the chosen repositories)                                                                                                                          |
| `target`    | `comment` (a comment draft), `description`, `field` (a rich-text field, by id and name), `namedField` (a rich-text field found on the issue by its name, any case), or `note` (an answer in the conversation, nothing to post) |
| `scope`     | `issue` (runs on one issue: buttons, menus, ⌘K, quick starts) or `general` (runs on a scope such as an epic or My work; its answer is always a note)                                                                           |
| `needsCode` | It only makes sense with code (What's left in code?): marked `needs code` in Settings › Assistant, left out of quick actions while no repository is linked                                                                     |
| `builtIn`   | On a default: which one it is, so Restore defaults finds it                                                                                                                                                                    |

Fields are per Jira site, so a shipped recipe can't know a field's id: its target is a `namedField`. `resolveTarget(target, issueRichFields)` settles it when the answer is written, to that field on the issue, else a comment draft; a draft's target (`DraftTarget`) is never a named field.

`normalizeRecipe` coerces anything untrusted (stored rows, files, IPC) into a recipe, dropping what it doesn't know. `recipeContent` is a recipe without its id, default marker and time: two recipes with the same content are the same recipe.

## Defaults

Relay ships these (`DEFAULT_RECIPES`); their ids are their `builtIn` names.

- On one issue: **Description from code** (the description; needs code), **Release notes** (a comment draft), **Testing instructions** (id `test-instructions`; the issue's Testing instructions field, by name), **What’s left in code?** (needs code), **What changed since last test?**, **Steps to reproduce**, **Edge cases**, **Summary**, **Release note, plain language** (a comment draft), **What’s blocking it?**, **Ready to ship?**, **Why is this here?**, **Draft a reply** (a comment draft), **Was it shipped?**
- General: **Weekly summary**, **Standup notes**, **What’s blocked?**, **Timesheet gaps**

Those without a target named here answer as a note. An install that already holds the earlier Test instructions (a comment draft) keeps it until Restore defaults.

- Seeded on the first read of the list: every default that is neither in the list nor removed joins the end, so a default added in a later version appears once.
- **Delete** a default and it is remembered as removed (`recipe_defaults_removed`), so it isn't seeded again.
- **Start clean** removes every default, edited or not, and remembers them all; your own recipes stay.
- **Restore defaults** resets every default to its shipped content, adds back the missing ones at the end, and forgets the removed list.

## Storage and changes

- Tables `recipes` (id, position, built_in, body as JSON, updated_at) and `recipe_defaults_removed` (0021_recipes.sql), read and written by `src/main/db/recipes.ts`.
- Query `recipes` returns the list in order (topic `recipes`).
- Mutations, local only and undoable by restoring the whole stored state (list and removed defaults): `recipeCreate`, `recipeSave`, `recipeDelete`, `recipeDuplicate`, `recipeReorder`, `recipeRestoreDefaults`, `recipeStartClean`, `recipesImport`. Undoing a change to one recipe opens it again (`recipes.edit`).
- `recipeSave` only updates: a save for a recipe deleted meanwhile is skipped. It never changes which default a recipe is.

## Export and import

- `recipes.export { ids? }` writes a `RecipesFile` (`{ app: 'relay', kind: 'recipes', version: 1, exportedAt, recipes }`) to a file the user picks; without `ids`, every recipe. Which default a recipe came from is left out.
- A file holds at most 200 recipes; an id is letters, digits, `_` and `-` (at most 100), a name is cut at 120 characters and instructions at 50,000.
- `recipes.readImport` reads a file and marks each recipe against the list: **new**, **replaces** (same id, other content) or **unchanged** (the same content is already here, under any id).
- The checklist (`ImportChecklistPresenter`) ticks new and replacing ones; unchanged ones show, disabled. `recipesImport { recipes, ids }` adds the ticked ones at the end or replaces by id; a replaced default stays that default.

## The Recipes page

Page `recipes`, in the sidebar above Assistant (**Go › Recipes**, `nav.recipes`, ⌘5), also reached from the Assistant page. It works like the Rules page:

- The list (`RecipesPageContainer`): a virtual list, filter **All · Issue · General**, drag to reorder, a row menu (Duplicate, Export…, Delete), and the header's **Recipes** menu: Import…, Export ▸ All Recipes… / This Recipe…, Restore Default Recipes, Start Clean… (asks first).
- The editor in the right panel (`RecipeEditorContainer`): name, icon, Runs on, Instructions, Reads, Result. Edits stay unsaved until **Save** (⌘S `recipes.save` → `recipeSave`, undoable), as on the Rules page: the editor keeps a draft per recipe with its edit history (`hooks/useRecipeDrafts.ts`, over the same `hooks/draftStore.ts` as rules'), which survives switching recipes or pages; while edited the footer reads `Delete … Duplicate Restore Save ⌘S`, ⌘Z / ⇧⌘Z step through the edits (`useLocalUndo`), and **Restore** (`recipes.restore`) drops them. Choosing **General** makes the result a note. The Result picker lists the site's rich-text fields (query `richTextFields`).
- Commands: `recipes.new` (⌘N), `recipes.import`, `recipes.exportSelected`, `recipes.duplicate` (⌘D), `recipes.delete` (⌘⌫, asks first), `recipes.save` (⌘S), `recipes.restore`, `recipes.restoreDefaults`, `recipes.startClean` (asks first), handled by the page; the keys are shared with the Rules page's (`SHARED_KEYS`), each page handling its own. The page publishes the open recipe to ⌘K as a `recipe` selection, so Duplicate, Export and Delete list under it. `recipes.edit { id }` opens the page on a recipe from anywhere (`useRecipeCommands`, in the window frame).
- Import's checklist is `ImportChecklistPresenter`, shared with the Rules page.

## On an issue

The Assistant part of every issue menu (`issueRecipeEntries`) lists the quick actions first (`quickActionsFor`), then the other `issue`-scope recipes under More recipes ▸. ⌘K lists every `issue`-scope recipe for the issue in focus. Both leave out recipes that need code while no repository is linked. Each runs `issue.runRecipe { key, recipeId }`.

## Quick actions

The pills at the top of a side panel's Assistant: a few recipes that run at once.

Each place takes its quick actions from the recipes of its scope (`QuickActionPlace`: `issue`, `inbox`, `general`), with shipped defaults per place (`DEFAULT_QUICK_ACTIONS`):

- On an issue or an epic: the quick actions the user ticked and ordered in Settings › Assistant › Quick actions (preference `quickActions`, docs/settings.md). Until the list is changed (null) the defaults stand: Description from code, Testing instructions, Release notes, Summary.
- On an Inbox item: Why is this here?, Summarise, Draft a reply, Was it shipped? (Summarise is the Summary recipe under Inbox's own word, `INBOX_PILL_LABELS`, while it keeps its shipped name). If none of those remain, the first `issue`-scope recipes.
- The Assistant page's new chat: the `general`-scope recipes as starter cards (Weekly summary, Standup notes, What’s blocked?, Timesheet gaps), else the first general recipes, custom ones included.
- `quickActionRows(stored, recipes)` gives Settings' checklist (the stored or default rows, then every other issue recipe unticked; recipes no longer there are dropped); `quickActionsFor(place, stored, recipes, hasRepos)` gives the pills and cards, without recipes that need code while no repository is linked.

The Recipes editor's **Needs code** box (under Reads, for a recipe on one issue) sets `needsCode`; ticking it ticks Code too.

## Adding a default

Add it to `DEFAULT_RECIPES` with a new stable id equal to its `builtIn`. Existing installs get it on their next start; one the user removed with Start clean stays removed until Restore defaults.
