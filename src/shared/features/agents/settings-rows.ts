// Settings › Access › Open in: the default app, and where Claude Code opens.

import { AGENT_TARGETS } from '../../agents';
import { settingRow } from '../../preferences';

export const AGENTS_ROWS = [
  settingRow({
    section: 'access',
    group: 'access.openIn',
    order: 10,
    id: 'access.agentDefault',
    label: 'Default app',
    paletteLabel: 'Open in: default app',
    description:
      'Where Open in…’s shortcut and the issue header’s button start a chat.',
    control: {
      type: 'select',
      pref: 'agentDefault',
      options: AGENT_TARGETS.map((info) => ({
        label: info.label,
        value: info.target,
      })),
    },
  }),
  settingRow({
    section: 'access',
    group: 'access.openIn',
    order: 20,
    id: 'access.claudeCodeIn',
    label: 'Claude Code opens in',
    paletteLabel: 'Open in: Claude Code opens in',
    description:
      'Claude Desktop’s Code tab, a terminal running the claude command, or Relay: the claude command runs unseen and answers in Relay’s chat.',
    control: {
      type: 'segmented',
      pref: 'claudeCodeIn',
      options: [
        { label: 'Claude Desktop', value: 'desktop' },
        { label: 'Terminal', value: 'terminal' },
        { label: 'Relay', value: 'relay' },
      ],
    },
  }),
];
