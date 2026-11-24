// Playbooks' files (docs/plans/playbooks.md › Playbooks › Import and
// export): `playbooks.export` and `playbooks.readImport`, as rules' and
// skills'. The export goes through outbound, so demo mode records it;
// importing is the `playbooksImport` mutation. Apart from
// features/playbooks.ts, which needs no Electron.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Playbook } from '../../shared/playbooks';
import {
  exportFileName,
  parsePlaybooksFile,
  playbookImportEntries,
  toPlaybooksFile,
  type PlaybooksImportPreview,
} from '../../shared/playbooks-file';
import type { AppContext } from '../core/context';
import { pickToOpen, pickToSave } from '../outbound/dialogs';

export function registerPlaybookFiles(
  context: AppContext,
  deps: { playbooks: () => Playbook[] },
) {
  const { commands } = context;

  commands.handle('playbooks.export', async (params, from) => {
    const all = deps.playbooks();
    const chosen = params?.ids
      ? all.filter((one) => params.ids?.includes(one.id))
      : all;
    if (chosen.length === 0) return;
    const filePath = await pickToSave(
      {
        defaultPath: exportFileName(chosen),
        filters: [{ name: 'Playbooks', extensions: ['json'] }],
      },
      from.window,
    );
    if (!filePath) return;
    await context.outbound.writeFiles([
      {
        path: filePath,
        content: `${JSON.stringify(toPlaybooksFile(chosen), null, 2)}\n`,
        mode: 0o644,
      },
    ]);
  });
  commands.handle(
    'playbooks.readImport',
    async (_params, from): Promise<PlaybooksImportPreview | null> => {
      const filePaths = await pickToOpen(
        {
          properties: ['openFile' as const],
          filters: [{ name: 'Playbooks', extensions: ['json'] }],
        },
        from.window,
      );
      if (!filePaths[0]) return null;
      const incoming = parsePlaybooksFile(await readFile(filePaths[0], 'utf8'));
      return {
        fileName: path.basename(filePaths[0]),
        entries: playbookImportEntries(incoming, deps.playbooks()),
      };
    },
  );
}
