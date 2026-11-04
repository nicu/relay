// The ask box's menus, and how Ask reads.

import { AGENT_TARGETS, type AgentTarget } from '../../shared/agents';
import type { MenuEntry } from '../hooks/useContextMenu';

/** What the box's keys do, under what's written. */
export const COMPOSER_HINT =
  '↵ send · ⇧↵ new line · / recipes · @ people · # issues';

/** Ask, naming the outside app it goes to. */
export const askLabel = (app: string | undefined) =>
  app ? `Ask ${app}` : 'Ask';

/** Ask's ⌄: Relay's Assistant, then the outside apps. */
export function sendToEntries(
  sendTo: AgentTarget | 'assistant',
  choose: (value: AgentTarget | 'assistant') => void,
): MenuEntry[] {
  return [
    { header: 'Ask in' },
    {
      label: 'Relay Assistant',
      checked: sendTo === 'assistant',
      run: () => choose('assistant'),
    },
    { separator: true },
    ...AGENT_TARGETS.map((info) => ({
      label: info.label,
      checked: sendTo === info.target,
      run: () => choose(info.target),
    })),
  ];
}

/** `#`'s menu: the issues to tag. */
export function composerIssueEntries({
  label,
  rows,
}: {
  label: string;
  rows: MenuEntry[];
}): MenuEntry[] {
  return [{ header: label }, ...rows];
}
