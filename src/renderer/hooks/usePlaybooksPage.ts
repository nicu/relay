import type { Playbook } from '../../shared/playbooks';
import { useMutation } from '../data/useMutation';
import {
  blankPlaybook,
  duplicatedPlaybook,
} from '../view-models/playbooksPage';
import { useCommandEntry } from './useCommandEntry';
import { useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useEntityListPage } from './useEntityListPage';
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
      entry('playbooks.duplicate', undefined, { label: 'Duplicate' }),
      { separator: true },
      ...triggers.entries(playbook.id),
    ],
    remove: {
      command: 'playbooks.delete',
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

  useCommandHandler('playbooks.new', () => create(blankPlaybook()));
  useCommandHandler(
    'playbooks.duplicate',
    () => current && create(duplicatedPlaybook(current)),
    !!current,
  );

  const openPlaybooksMenu = () =>
    void playbooksMenu.show([entry('playbooks.new')]);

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
  };
}

export type PlaybooksPage = ReturnType<typeof usePlaybooksPage>;
