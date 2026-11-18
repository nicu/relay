import { useState, type KeyboardEvent } from 'react';
import { nextAfter } from '../../shared/list-page';
import type { Playbook } from '../../shared/playbooks';
import { useMutation } from '../data/useMutation';
import {
  blankPlaybook,
  duplicatedPlaybook,
} from '../view-models/playbooksPage';
import { useCommandHandler } from './useCommands';
import { useContextMenu, useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useListPageCursor } from './useListPageCursor';
import { usePaletteContext } from './usePaletteContext';
import { usePlatform } from './usePlatform';
import { selectPlaybook, usePlaybooksCursor } from './usePlaybooksCursor';
import { useStore } from './useStore';

/**
 * The Playbooks page's state and handlers, like `useSkillsPage`: the list,
 * the playbook commands (⌘N, ⌘D, ⌘⌫), drag to reorder.
 */
export function usePlaybooksPage() {
  const { acceleratorFor } = usePlatform();
  const all = useStore('playbooks');
  const cursor = usePlaybooksCursor();
  const openMenu = useContextMenu();
  const save = useMutation('playbookSave');
  const reorder = useMutation('playbookReorder');
  const remove = useMutation('playbookDelete');
  const [confirm, setConfirm] = useState<Playbook | null>(null);
  const playbooksMenu = useMenuButton();
  const current = all.find((one) => one.id === cursor.current);

  const { listRef, markNew } = useListPageCursor({
    all,
    shown: all,
    idOf: (playbook: Playbook) => playbook.id,
    rowIndex: (id) => all.findIndex((one) => one.id === id),
    current: cursor.current,
    status: 'ready',
    select: selectPlaybook,
  });

  usePaletteContext(
    current
      ? { kinds: ['playbook'], count: 1, title: current.name, issueKeys: [] }
      : null,
  );

  const create = (playbook: Playbook) => {
    void save.run({ playbook });
    markNew(playbook.id);
    selectPlaybook(playbook.id, true);
  };
  const duplicate = (playbook: Playbook | undefined) => {
    if (playbook) create(duplicatedPlaybook(playbook));
  };
  const askDelete = (playbook: Playbook | undefined) => {
    if (playbook) setConfirm(playbook);
  };
  const deleteNow = (playbook: Playbook) => {
    setConfirm(null);
    const next = nextAfter(all, (one) => one.id, playbook.id);
    void remove.run({ id: playbook.id });
    selectPlaybook(next ? next.id : null);
  };

  useCommandHandler('playbooks.new', () => create(blankPlaybook()));
  useCommandHandler('playbooks.duplicate', () => duplicate(current), !!current);
  useCommandHandler('playbooks.delete', () => askDelete(current), !!current);

  const rowMenu = (playbook: Playbook, at?: { x: number; y: number }) => {
    selectPlaybook(playbook.id);
    void openMenu(
      [
        { header: playbook.name },
        {
          label: 'Duplicate',
          accelerator: acceleratorFor('playbooks.duplicate'),
          run: () => duplicate(playbook),
        },
        { separator: true },
        {
          label: 'Delete…',
          accelerator: acceleratorFor('playbooks.delete'),
          run: () => askDelete(playbook),
        },
      ],
      at,
    );
  };

  /** ↵ on the row under the cursor; true when it took the key. */
  const rowKey = (event: KeyboardEvent, focusedIndex: number) => {
    const playbook = all[focusedIndex];
    if (!playbook || event.metaKey || event.ctrlKey || event.altKey)
      return false;
    if (event.key === 'Enter') {
      event.preventDefault();
      selectPlaybook(playbook.id, true);
      return true;
    }
    return false;
  };

  const reorderable = useDragReorder(
    all.map((one) => one.id),
    (ids) => void reorder.run({ ids }),
  );

  return {
    all,
    openId: cursor.current,
    listRef,
    playbooksMenu,
    rowMenu,
    rowKey,
    rowProps: reorderable.rowProps,
    confirm,
    deleteNow,
    cancelConfirm: () => setConfirm(null),
  };
}

export type PlaybooksPage = ReturnType<typeof usePlaybooksPage>;
