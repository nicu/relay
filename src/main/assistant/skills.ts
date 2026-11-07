// Skills' files (docs/skills.md): `skills.export` and
// `skills.readImport`, like rules' (features/rules.ts). The list itself is
// data (query `skills`, `skill*` mutations).

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog } from 'electron';
import {
  parseSkillsFile,
  skillContent,
  toSkillsFile,
  type SkillsImportPreview,
} from '../../shared/skills';
import type { AppContext } from '../core/context';
import type { Queries } from '../data/queries';

export interface SkillsDeps {
  queries: Pick<Queries, 'skills'>;
}

export function registerSkills(context: AppContext, deps: SkillsDeps) {
  const { commands } = context;
  const list = () => deps.queries.skills({}).data;
  const focused = () => BrowserWindow.getFocusedWindow() ?? undefined;

  commands.handle('skills.export', async (params) => {
    const all = list();
    const chosen = params?.ids
      ? all.filter((r) => params.ids?.includes(r.id))
      : all;
    if (chosen.length === 0) return;
    const name =
      chosen.length === 1
        ? `${chosen[0].name.replace(/[^\w -]+/g, '').trim() || 'skill'}.json`
        : 'relay-skills.json';
    const options = {
      defaultPath: name,
      filters: [{ name: 'Skills', extensions: ['json'] }],
    };
    const window = focused();
    const { canceled, filePath } = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return;
    // Which default a skill came from is this app's business, not the file's.
    const skills = chosen.map(({ builtIn: _builtIn, ...skill }) => skill);
    await writeFile(
      filePath,
      `${JSON.stringify(toSkillsFile(skills), null, 2)}\n`,
    );
  });

  commands.handle(
    'skills.readImport',
    async (): Promise<SkillsImportPreview | null> => {
      const options = {
        properties: ['openFile' as const],
        filters: [{ name: 'Skills', extensions: ['json'] }],
      };
      const window = focused();
      const { canceled, filePaths } = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      if (canceled || !filePaths[0]) return null;
      const incoming = parseSkillsFile(await readFile(filePaths[0], 'utf8'));
      const current = list();
      const byId = new Map(current.map((skill) => [skill.id, skill]));
      // The same content under any id is already here.
      const contents = new Set(current.map(skillContent));
      return {
        fileName: path.basename(filePaths[0]),
        entries: incoming.map((skill) => ({
          skill,
          state: contents.has(skillContent(skill))
            ? 'unchanged'
            : byId.has(skill.id)
              ? 'replaces'
              : 'new',
        })),
      };
    },
  );
}
