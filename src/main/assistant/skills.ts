// Skills' files (docs/skills.md): `skills.export` and
// `skills.readImport`, like rules' (features/rules.ts). The list itself is
// data (query `skills`, `skill*` mutations).

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pickToOpen, pickToSave } from '../outbound/dialogs';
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

  commands.handle('skills.export', async (params, from) => {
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
    const filePath = await pickToSave(options, from.window);
    if (!filePath) return;
    // Which default a skill came from is this app's business, not the file's.
    const skills = chosen.map(({ builtIn: _builtIn, ...skill }) => skill);
    // Through outbound, so demo mode records it.
    await context.outbound.writeFiles([
      {
        path: filePath,
        content: `${JSON.stringify(toSkillsFile(skills), null, 2)}\n`,
        mode: 0o644,
      },
    ]);
  });

  commands.handle(
    'skills.readImport',
    async (_params, from): Promise<SkillsImportPreview | null> => {
      const options = {
        properties: ['openFile' as const],
        filters: [{ name: 'Skills', extensions: ['json'] }],
      };
      const filePaths = await pickToOpen(options, from.window);
      if (!filePaths[0]) return null;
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
