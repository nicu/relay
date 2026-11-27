import type { Playbook } from '../../shared/playbooks';
import { useMutation } from '../data/useMutation';
import {
  blankPlaybook,
  duplicatedPlaybook,
} from '../view-models/playbooksPage';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useEntityListPage } from './useEntityListPage';
import { useImportChecklist } from './useImportChecklist';
import { usePlaybookTriggers } from './usePlaybookTriggers';
import { useStore } from './useStore';

const idOf = (playbook: Playbook) => playbook.id;

/**
 * The Playbooks page's state and handlers, on the list pages' hook
 * (`useEntityListPage`) as the Skills page's: the list, the playbook
 * commands (⌘N, ⌘D, ⌘⌫), drag to reorder. Deleting is an undo step.
 */
export function usePlaybooksPage() {
  const entry = useCommandEntry();
  const all = useStore('playbooks');
  const save = useMutation('playbookSave');
  const reorder = useMutation('playbookReorder');
  const remove = useMutation('playbookDelete');
  const importPlaybooks = useMutation('playbooksImport');
  const playbooksMenu = useMenuButton();

  const page = useEntityListPage<Playbook>({
    page: 'playbooks',
    all,
    shown: all,
    idOf,
    status: 'ready',
    palette: (current) => ({
      kinds: ['playbook'],
      count: 1,
      title: current.name,
      issueKeys: [],
    }),
    header: (playbook) => playbook.name,
    menu: (playbook) => [
      entry(
        'automation.duplicate',
        { kind: 'playbook' },
        { label: 'Duplicate' },
      ),
      entry(
        'automation.exportSelected',
        { kind: 'playbook' },
        { label: 'Export…' },
      ),
      { separator: true },
      ...triggers.entries(playbook.id),
    ],
    remove: {
      command: 'automation.delete',
      kind: 'playbook',
      run: (targets) => {
        for (const one of targets) void remove.run({ id: one.id });
      },
    },
  });
  const { current, markNew, select } = page;
  const triggers = usePlaybookTriggers(current?.id);

  const create = (playbook: Playbook) => {
    void save.run({ playbook });
    markNew(playbook.id);
    select(playbook.id, true);
  };

  useCommandHandler(
    'automation.new',
    () => create(blankPlaybook()),
    true,
    false,
    'playbook',
  );
  useCommandHandler(
    'automation.duplicate',
    () => current && create(duplicatedPlaybook(current)),
    !!current,
    false,
    'playbook',
  );

  // Import and export, as the Skills page's: a checklist of what the
  // file would add or replace, one undo step.
  const importing = useImportChecklist(
    () => runCommand('playbooks.readImport', undefined),
    (e) => e.playbook.id,
  );
  const applyImport = () => {
    if (!importing.state) return;
    const { preview, chosen } = importing.state;
    const ids = preview.entries
      .filter((e) => e.state !== 'unchanged' && chosen.has(e.playbook.id))
      .map((e) => e.playbook.id);
    void importPlaybooks.run({
      playbooks: preview.entries.map((e) => e.playbook),
      ids,
    });
    importing.close();
  };
  useCommandHandler(
    'automation.import',
    () => void importing.start(),
    true,
    false,
    'playbook',
  );
  useCommandHandler(
    'automation.exportSelected',
    () => {
      if (current) void runCommand('playbooks.export', { ids: [current.id] });
    },
    !!current,
    false,
    'playbook',
  );

  // The header's Playbooks menu: what acts on all of them.
  const openPlaybooksMenu = () =>
    void playbooksMenu.show([
      entry('automation.new', { kind: 'playbook' }),
      { separator: true },
      entry('automation.import', { kind: 'playbook' }),
      {
        label: 'Export',
        submenu: () => [
          entry('playbooks.export', undefined, { label: 'All playbooks…' }),
          {
            ...entry(
              'automation.exportSelected',
              { kind: 'playbook' },
              {
                label: 'This playbook…',
              },
            ),
            enabled: !!current,
          },
        ],
        run: () => {},
      },
    ]);

  const reorderable = useDragReorder(
    all.map(idOf),
    (ids) => void reorder.run({ ids }),
  );

  return {
    ...page,
    all,
    playbooksMenu,
    openPlaybooksMenu,
    rowProps: reorderable.rowProps,
    importing,
    applyImport,
  };
}

export type PlaybooksPage = ReturnType<typeof usePlaybooksPage>;
