import { useFloatDrag } from '../hooks/useFloatDrag';
import { ChatOverlayLayout } from '../layouts/ChatOverlayLayout';
import { FloatWindow } from '../primitives';
import { AssistantDockContainer } from './AssistantDockContainer';

/**
 * The floating chat over the window, dragged by its head and kept inside
 * the window (`useFloatDrag`).
 */
export function WindowChatOverlayContainer() {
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
            place="float"
            onDragStart={drag.onDragStart}
          />
        </FloatWindow>
      }
    />
  );
}
