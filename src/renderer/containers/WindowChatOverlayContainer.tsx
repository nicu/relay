import { ChatOverlayLayout } from '../layouts/ChatOverlayLayout';
import { FloatWindow } from '../primitives';
import { AssistantFloatContainer } from './AssistantFloatContainer';

/**
 * The floating chat over the page, at the bottom right above the status
 * bar's tabs.
 */
export function WindowChatOverlayContainer() {
  return (
    <ChatOverlayLayout
      floating={
        <FloatWindow testId="assistant-float" label="Assistant">
          <AssistantFloatContainer />
        </FloatWindow>
      }
    />
  );
}
