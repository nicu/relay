import type { ChatState } from '../../shared/assistant';
import { ToneIcon } from '../primitives';
import { ChatStatePresenter } from './ChatStatePresenter';

/** A chat's mark in History: its state, else that it went to an outside app. */
export function AssistantChatMarkPresenter({
  state,
}: {
  /** Answering, or needing you; none: it went to an outside app. */
  state: ChatState | null;
}) {
  return state ? (
    <ChatStatePresenter state={state} />
  ) : (
    <ToneIcon name="arrow-up-right" tone="faint" size="sm" />
  );
}
