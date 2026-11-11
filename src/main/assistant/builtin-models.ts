// The Built-in provider's models on this computer (docs/plans/builtin-model.md),
// and search's embedding models (docs/plans/hybrid-search.md):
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
  CATALOG_MODELS,
  catalogModel,
  DEFAULT_EMBEDDING_MODEL,
  embeddingModel,
  type CatalogModelId,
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
      CATALOG_MODELS.map((model) => [model.id, absentDownload(model)]),
    ) as ModelDownloads,
  );
  const get = (id: CatalogModelId) => stores.get('assistant.models')[id];
  const set = (id: CatalogModelId, change: Partial<ModelDownload>) =>
    stores.set('assistant.models', {
      ...stores.get('assistant.models'),
      [id]: { ...get(id), ...change },
    });

  // What an earlier run left: a checked file, or a partial one to resume.
  void Promise.all(
    CATALOG_MODELS.map(async (model) =>
      set(model.id, await modelOnDisk(dir, model)),
    ),
  );

  /** The running downloads' stops, by model. */
  const running = new Map<CatalogModelId, AbortController>();

  /**
   * `id` (a chat or an embedding model), else the model chosen in
   * Settings › Model, else the first.
   */
  const modelOf = (params: { id?: string } | undefined) => {
    if (params?.id) {
      const named = catalogModel(params.id);
      if (!named) throw new Error(`No built-in model is named ${params.id}.`);
      return named;
    }
    const id = stores.get('app.preferences').assistant.model;
    return builtinModel(id) ?? BUILTIN_MODELS[0];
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

/**
 * Search's embedding model (docs/plans/hybrid-search.md) when its checked
 * file is on this computer, else null: search is by words alone until then.
 */
export function readyEmbeddingModel(
  context: Pick<AppContext, 'stores'>,
): { id: string; file: string } | null {
  const model = embeddingModel(DEFAULT_EMBEDDING_MODEL);
  if (!model) return null;
  return context.stores.get('assistant.models')[model.id]?.state === 'ready'
    ? { id: model.id, file: modelFile(modelsDir(), model) }
    : null;
}
