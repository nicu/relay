import { useLayoutEffect, useRef, useState } from 'react';
import type { TabGroupColor } from '../../shared/tabs';
import { runCommand } from '../hooks/useCommands';
import { useDismiss } from '../hooks/useDismiss';
import { useTabs } from '../hooks/useTabs';
import { FloatingLayout } from '../layouts/FloatingLayout';
import { GroupEditorPresenter } from '../presenters/GroupEditorPresenter';

/** Gap between the group's row and the editor. */
const GAP = 6;

/**
 * A tab group's name and colour (`tabs.editGroup`), beside its row in the
 * sidebar. The name saves on Enter or a click outside; the colour on a click.
 */
export function GroupEditorContainer({
  groupId,
  onClose,
}: {
  groupId: string;
  onClose: () => void;
}) {
  const { view } = useTabs();
  const group = view.groups.find((g) => g.id === groupId);
  const [name, setName] = useState(group?.name ?? '');
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // Beside the group's row in the sidebar; with its section folded (or a
  // ⌘K run), beside the sidebar's top.
  useLayoutEffect(() => {
    const row = document.querySelector(`[data-tab-group="${groupId}"]`);
    const sidebar = document.querySelector('nav[aria-label="Primary"]');
    const box = (row ?? sidebar)?.getBoundingClientRect();
    if (box) setAt({ x: box.right + GAP, y: box.top });
  }, [groupId]);

  const save = () => {
    if (name.trim() && name.trim() !== group?.name) {
      void runCommand('tabs.updateGroup', { id: groupId, name });
    }
    onClose();
  };
  useDismiss(true, [ref], save);

  // Closed or gone from under the editor.
  if (!group || !at) return null;
  return (
    <FloatingLayout x={at.x} y={at.y} floatingRef={ref}>
      <GroupEditorPresenter
        name={name}
        tone={group.color}
        onNameChange={setName}
        onToneChange={(color: TabGroupColor) =>
          void runCommand('tabs.updateGroup', { id: groupId, color })
        }
        onDone={save}
      />
    </FloatingLayout>
  );
}
