// What Settings › Access's list says: one level for every AI assistant
// (Relay's and each MCP client), and one for each plugin Relay doesn't ship,
// with the same Off / Read / Read & write.

import { ACCESS_LEVELS, type AccessLevel } from '../../shared/access';
import type { AssistantSettings } from '../../shared/assistant';

export const ACCESS_LABELS: Record<AccessLevel, string> = {
  off: 'Off',
  read: 'Read',
  'read-write': 'Read & write',
};

/** The levels a row offers, as the control's options. */
export const accessOptions = (levels: readonly AccessLevel[] = ACCESS_LEVELS) =>
  levels.map((value) => ({ value, label: ACCESS_LABELS[value] }));

/** The Assistant's line under its name: where it runs, or that it's off. */
export function assistantAccessMeta(assistant: AssistantSettings) {
  return assistant.provider === 'off'
    ? 'Inside Relay · no model chosen (Settings › AI model)'
    : 'Inside Relay · on the model in Settings › AI model';
}

/** The MCP server's own line beside its switch, when it's off. */
export const MCP_SERVER_OFF_NOTE =
  'Off: no app reaches Relay through MCP, whatever its row allows.';
