import { HeaderBar } from '../primitives';
import {
  AskAssistantPresenter,
  type AskAssistant,
} from './AskAssistantPresenter';

/**
 * A side panel's toolbar row when it has no other (an issue page's rail,
 * an editor): ✦ Ask the Assistant on its left, as the other panels'.
 */
export function PanelToolbarPresenter({
  assistant,
}: {
  assistant: AskAssistant;
}) {
  return (
    <HeaderBar
      testId="panel-toolbar"
      toolbar
      start={<AskAssistantPresenter {...assistant} />}
    />
  );
}
