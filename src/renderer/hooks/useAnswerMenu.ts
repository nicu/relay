import { useState } from 'react';
import type { MenuPoint } from '../primitives';
import type { ConversationEntryView } from '../view-models/conversationEntries';
import {
  answerMenu,
  type AnswerMenuContext,
  type ConversationActions,
} from '../view-models/conversationMessage';
import { useContextMenu } from './useContextMenu';
import { usePlatform } from './usePlatform';

/** An answer's menu, and which answer has it open (its row stays marked). */
export function useAnswerMenu(
  actions: ConversationActions,
  context: Omit<AnswerMenuContext, 'acceleratorFor'>,
) {
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const show = (entry: ConversationEntryView, at?: MenuPoint) => {
    if (entry.kind !== 'answer' || entry.error) return;
    setMenuFor(entry.id);
    void openMenu(
      answerMenu(entry, actions, { ...context, acceleratorFor }),
      at,
    ).finally(() => setMenuFor(null));
  };
  return { menuFor, show };
}
