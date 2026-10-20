# Recipes

A recipe is a reusable job for the Assistant (docs/assistant.md): what it is asked to do, what it reads, and where its answer goes. Recipes live in the app's database, never in repositories, and travel between machines as JSON files.

## Model (`src/shared/recipes.ts`)

| Part      | What                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`    | Shown on buttons, menus, ⌘K and the list                                                                                                             |
| `icon`    | An `Icon` primitive name from `RECIPE_ICONS`                                                                                                         |
| `prompt`  | The instructions, in Markdown: the system prompt of a run                                                                                            |
| `reads`   | Any of `issue`, `comments`, `fields` (the issue's rich-text fields), `code` (the chosen repositories)                                                |
| `target`  | `comment` (a comment draft), `description`, `field` (a rich-text field, by id and name), or `note` (an answer in the conversation, nothing to post)  |
| `scope`   | `issue` (runs on one issue: buttons, menus, ⌘K, quick starts) or `general` (runs on a scope such as an epic or My work; its answer is always a note) |
| `builtIn` | On a default: which one it is, so Restore defaults finds it                                                                                          |

`normalizeRecipe` coerces anything untrusted (stored rows, files, IPC) into a recipe, dropping what it doesn't know. `recipeContent` is a recipe without its id, default marker and time: two recipes with the same content are the same recipe.

## Defaults

Relay ships **Test instructions** (a comment draft from the issue and its code), **Release notes** (a user-facing note as a comment draft) and **Description from code** (a new description). Their ids are their `builtIn` names.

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

Page `recipes`, reached by **Go to › Assistant › Recipes** (`nav.recipes`) and from the Assistant page. It works like Flow › Rules:

- The list (`RecipesPageContainer`): a virtual list, filter **All · Issue · General**, drag to reorder, a row menu (Duplicate, Export…, Delete), and the header's **Recipes** menu: Import…, Export ▸ All Recipes… / This Recipe…, Restore Default Recipes, Start Clean… (asks first).
- The editor in the right panel (`RecipeEditorContainer`): name, icon, Runs on, Instructions, Reads, Result. Edits save as they're made (`recipeSave` with `undoable: false`, after a short pause, or at once with **Save**, ⌘S `recipes.save`); ⌘Z in the editor steps through its edits. Choosing **General** makes the result a note. The Result picker lists the site's rich-text fields (query `richTextFields`).
- Commands: `recipes.new` (⌘N), `recipes.import`, `recipes.exportSelected`, `recipes.duplicate` (⌘D), `recipes.delete` (⌘⌫, asks first), `recipes.save` (⌘S), `recipes.restoreDefaults`, `recipes.startClean` (asks first), handled by the page; the keys are shared with Flow › Rules' (`SHARED_KEYS`), each page handling its own. The page publishes the open recipe to ⌘K as a `recipe` selection, so Duplicate, Export and Delete list under it. `recipes.edit { id }` opens the page on a recipe from anywhere (`useRecipeCommands`, in the window frame).
- Import's checklist is `ImportChecklistPresenter`, shared with Flow › Rules.

## On an issue

Every `issue`-scope recipe, in list order, is in the Assistant part of every issue menu (`issueRecipeEntries`), in ⌘K for the issue in focus, as a button on the issue and as a quick start in an empty conversation. Each runs `issue.runRecipe { key, recipeId }`.

## Adding a default

Add it to `DEFAULT_RECIPES` with a new stable id equal to its `builtIn`. Existing installs get it on their next start; one the user removed with Start clean stays removed until Restore defaults.
