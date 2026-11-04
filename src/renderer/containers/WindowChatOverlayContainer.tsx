import type { AssistantScope } from '../../shared/pages';
import { useFloatDrag } from '../hooks/useFloatDrag';
import { ChatOverlayLayout } from '../layouts/ChatOverlayLayout';
import { FloatWindow } from '../primitives';
import { AssistantDockContainer } from './AssistantDockContainer';

/**
 * The floating chat over the window, dragged by its head and kept inside
 * the window (`useFloatDrag`).
 */
export function WindowChatOverlayContainer({
  selection,
}: {
  selection: AssistantScope | null;
}) {
  const drag = useFloatDrag();
  return (
    <ChatOverlayLayout
      floating={
        <FloatWindow
          testId="assistant-float"
          label="Assistant"
          offset={drag.offset}
        >
          <AssistantDockContainer
            selection={selection}
            place="float"
            onDragStart={drag.onDragStart}
          />
        </FloatWindow>
      }
    />
  );
}
