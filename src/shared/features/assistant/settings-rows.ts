// Settings › AI model: the provider, its endpoint, key and model, a
// Built-in model's download and how long it stays loaded, and what leaves
// the computer.

import { formatMinutes } from '../../format';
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
      'Claude or OpenAI (GPT, Codex) with your API key, any server with an OpenAI-compatible API, on this computer or remote, or Built-in. Off turns the Assistant off.',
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
    order: 50,
    id: 'model.download',
    label: 'Download',
    paletteLabel: 'Built-in model download',
    control: { type: 'assistant', part: 'download' },
    shownWhen: 'builtin',
  }),
  settingRow({
    section: 'model',
    group: 'model.model',
    order: 60,
    id: 'model.builtinKeepLoaded',
    label: 'Keep loaded',
    paletteLabel: 'Keep built-in model loaded',
    description:
      'After an answer, the model stays in memory this long so the next answer starts at once; it unloads when it’s idle longer. About 5 GB while loaded.',
    control: {
      type: 'select',
      pref: 'builtinKeepLoadedMinutes',
      options: [
        { label: 'Unload after each answer', value: 0 },
        { label: formatMinutes(2), value: 2 },
        { label: formatMinutes(5), value: 5 },
        { label: formatMinutes(10), value: 10 },
        { label: formatMinutes(30), value: 30 },
        { label: formatMinutes(60), value: 60 },
      ],
    },
    shownWhen: 'builtin',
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
