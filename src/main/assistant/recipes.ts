// Recipes' files (docs/recipes.md): `recipes.export` and
// `recipes.readImport`, like rules' (features/rules.ts). The list itself is
// data (query `recipes`, `recipe*` mutations).

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog } from 'electron';
import {
  parseRecipesFile,
  recipeContent,
  toRecipesFile,
  type RecipesImportPreview,
} from '../../shared/recipes';
import type { AppContext } from '../core/context';
import type { Queries } from '../data/queries';

export interface RecipesDeps {
  queries: Pick<Queries, 'recipes'>;
}

export function registerRecipes(context: AppContext, deps: RecipesDeps) {
  const { commands } = context;
  const list = () => deps.queries.recipes({}).data;
  const focused = () => BrowserWindow.getFocusedWindow() ?? undefined;

  commands.handle('recipes.export', async (params) => {
    const all = list();
    const chosen = params?.ids
      ? all.filter((r) => params.ids?.includes(r.id))
      : all;
    if (chosen.length === 0) return;
    const name =
      chosen.length === 1
        ? `${chosen[0].name.replace(/[^\w -]+/g, '').trim() || 'recipe'}.json`
        : 'relay-recipes.json';
    const options = {
      defaultPath: name,
      filters: [{ name: 'Recipes', extensions: ['json'] }],
    };
    const window = focused();
    const { canceled, filePath } = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return;
    // Which default a recipe came from is this app's business, not the file's.
    const recipes = chosen.map(({ builtIn: _builtIn, ...recipe }) => recipe);
    await writeFile(
      filePath,
      `${JSON.stringify(toRecipesFile(recipes), null, 2)}\n`,
    );
  });

  commands.handle(
    'recipes.readImport',
    async (): Promise<RecipesImportPreview | null> => {
      const options = {
        properties: ['openFile' as const],
        filters: [{ name: 'Recipes', extensions: ['json'] }],
      };
      const window = focused();
      const { canceled, filePaths } = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      if (canceled || !filePaths[0]) return null;
      const incoming = parseRecipesFile(await readFile(filePaths[0], 'utf8'));
      const current = list();
      const byId = new Map(current.map((recipe) => [recipe.id, recipe]));
      // The same content under any id is already here.
      const contents = new Set(current.map(recipeContent));
      return {
        fileName: path.basename(filePaths[0]),
        entries: incoming.map((recipe) => ({
          recipe,
          state: contents.has(recipeContent(recipe))
            ? 'unchanged'
            : byId.has(recipe.id)
              ? 'replaces'
              : 'new',
        })),
      };
    },
  );
}
