// The Built-in provider's models on this computer (docs/plans/builtin-model.md):
// store `assistant.models` and `assistant.downloadModel`,
// `assistant.pauseModelDownload`, `assistant.removeModel`. Files live in
// userData/models/ (one folder for every account) and arrive through
// `context.outbound.download`, so demo mode records them instead. The model
// itself only ever runs in the Assistant's utility process (worker.ts).

import path from 'node:path';
import { app } from 'electron';
import {
  absentDownload,
  BUILTIN_MODELS,
  builtinModel,
  type BuiltinModel,
  type BuiltinModelId,
  type ModelDownload,
  type ModelDownloads,
} from '../../shared/builtin-models';
import type { AppContext } from '../core/context';
import {
  downloadModel,
  ModelRefused,
  modelFile,
  modelOnDisk,
  removeModel,
} from '../models/download';

/** userData/models/: where Built-in models are kept. */
export const modelsDir = () => path.join(app.getPath('userData'), 'models');

/** How often a download's progress reaches the store (and every window). */
const PROGRESS_MS = 250;

export function registerBuiltinModels(context: AppContext) {
  const { commands, stores, outbound } = context;
  const dir = modelsDir();
  stores.define(
    'assistant.models',
    Object.fromEntries(
      BUILTIN_MODELS.map((model) => [model.id, absentDownload(model)]),
    ) as ModelDownloads,
  );
  const get = (id: BuiltinModelId) => stores.get('assistant.models')[id];
  const set = (id: BuiltinModelId, change: Partial<ModelDownload>) =>
    stores.set('assistant.models', {
      ...stores.get('assistant.models'),
      [id]: { ...get(id), ...change },
    });

  // What an earlier run left: a checked file, or a partial one to resume.
  void Promise.all(
    BUILTIN_MODELS.map(async (model) =>
      set(model.id, await modelOnDisk(dir, model)),
    ),
  );

  /** The running downloads' stops, by model. */
  const running = new Map<BuiltinModelId, AbortController>();

  /** `id`, else the model chosen in Settings › Model, else the default. */
  const modelOf = (params: { id?: string } | undefined): BuiltinModel => {
    const id = params?.id ?? stores.get('app.preferences').assistant.model;
    const model = builtinModel(id) ?? BUILTIN_MODELS[0];
    if (params?.id && model.id !== params.id)
      throw new Error(`No built-in model is named ${params.id}.`);
    return model;
  };

  commands.handle('assistant.downloadModel', async (params) => {
    const model = modelOf(params);
    const { id } = model;
    if (running.has(id)) return get(id);
    const stop = new AbortController();
    running.set(id, stop);
    set(id, { state: 'downloading', error: null, recorded: false });
    let shownAt = 0;
    try {
      const ended = await downloadModel({
        fetcher: outbound.download,
        model,
        dir,
        signal: stop.signal,
        onProgress: (received) => {
          if (Date.now() - shownAt < PROGRESS_MS) return;
          shownAt = Date.now();
          set(id, { received });
        },
        onVerifying: () =>
          set(id, { state: 'verifying', received: model.size }),
      });
      if (ended === 'recorded') {
        set(id, { state: 'absent', recorded: true });
      } else {
        set(id, await modelOnDisk(dir, model));
      }
    } catch (error) {
      const onDisk = await modelOnDisk(dir, model);
      set(id, {
        state: 'failed',
        received: onDisk.received,
        error:
          error instanceof ModelRefused
            ? error.message
            : `The download failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      running.delete(id);
    }
    return get(id);
  });

  commands.handle('assistant.pauseModelDownload', (params) => {
    running.get(modelOf(params).id)?.abort();
  });

  commands.handle('assistant.removeModel', async (params) => {
    const model = modelOf(params);
    running.get(model.id)?.abort();
    await removeModel(dir, model);
    set(model.id, absentDownload(model));
  });
}

/** The model's checked file when it's ready to run, else undefined. */
export function readyModelFile(
  context: Pick<AppContext, 'stores'>,
  id: string,
) {
  const model = builtinModel(id);
  if (!model) return undefined;
  return context.stores.get('assistant.models')[model.id]?.state === 'ready'
    ? modelFile(modelsDir(), model)
    : undefined;
}
