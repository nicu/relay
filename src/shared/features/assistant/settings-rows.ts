// Settings › AI model: the provider, its endpoint, key and model, and what
// leaves the computer.

import { settingRow } from '../../preferences';

export const ASSISTANT_ROWS = [
  settingRow({
    section: 'model',
    group: 'model.model',
    order: 10,
    id: 'model.provider',
    label: 'Provider',
    paletteLabel: 'Assistant provider',
    description:
      'Claude or OpenAI (GPT, Codex) with your API key, any server with an OpenAI-compatible API, on this computer or remote, or Claude Code or Codex signed in on this computer. Off turns the Assistant off.',
    control: { type: 'assistant', part: 'provider' },
  }),
  settingRow({
    section: 'model',
    group: 'model.model',
    order: 20,
    id: 'model.baseUrl',
    label: 'Endpoint',
    paletteLabel: 'Model endpoint',
    description:
      'The server’s OpenAI-compatible base URL, usually ending in /v1.',
    control: { type: 'assistant', part: 'baseUrl' },
    shownWhen: 'endpoint',
  }),
  settingRow({
    section: 'model',
    group: 'model.model',
    order: 30,
    id: 'model.apiKey',
    label: 'API key',
    paletteLabel: 'Model API key',
    control: { type: 'assistant', part: 'apiKey' },
    shownWhen: 'apiKey',
  }),
  settingRow({
    section: 'model',
    group: 'model.model',
    order: 40,
    id: 'model.model',
    label: 'Model',
    paletteLabel: 'Model name',
    control: { type: 'assistant', part: 'model' },
    shownWhen: 'model',
  }),
  settingRow({
    section: 'model',
    group: 'model.model',
    order: 70,
    id: 'model.privacy',
    label: 'What leaves this computer',
    control: { type: 'assistant', part: 'privacy' },
  }),
];
