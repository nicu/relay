// The ask box's menus, and how Ask reads.

import { AGENT_TARGETS, type AgentTarget } from '../../shared/agents';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { NewChatAbout } from '../../shared/conversations';

/** What the box's keys do, under what's written. */
export const COMPOSER_HINT =
  '↵ send · ⇧↵ new line · / recipes · @ people · # issues';

/** The key a new chat is about, while `#` picked one. */
export const pickedAbout = (about: NewChatAbout) =>
  about.kind === 'myWork' ? undefined : about.key;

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

/** `#`'s menu: a new chat's leads with My work, a chat's is the issues. */
export function composerIssueEntries({
  label,
  rows,
  newChat,
  about,
  onMyWork,
}: {
  label: string;
  rows: MenuEntry[];
  newChat: boolean;
  about: NewChatAbout;
  onMyWork: () => void;
}): MenuEntry[] {
  if (!newChat) return [{ header: label }, ...rows];
  return [
    { header: label },
    {
      label: 'My work',
      checked: about.kind === 'myWork',
      run: onMyWork,
    },
    ...(rows.length > 0 ? [{ separator: true } as const] : []),
    ...rows,
  ];
}
