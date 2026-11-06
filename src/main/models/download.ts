// Downloads a Built-in model's file (shared/builtin-models.ts) into
// userData/models/: only over https from Hugging Face's hosts, every
// redirect checked, into `<file>.partial`, which a pause keeps and a resume
// continues with an HTTP Range request. The whole file's size and SHA-256
// are checked before it takes its name, so a file under its own name has
// always been checked. Electron-free: main hands in the request
// (`ModelFetcher`, through `context.outbound`).

import { createHash, type Hash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { BuiltinModel } from '../../shared/builtin-models';
import type { Fetched, Outbound } from '../outbound/outbound';

/**
 * A GET of `url` from byte `from` on (a Range request when it's past 0),
 * asking `allowRedirect` before each redirect; null: demo mode recorded it
 * instead. `context.outbound.download`.
 */
export type ModelFetcher = Outbound['download'];

/** A download refused for what it is (wrong host, size or checksum), not a network failure. */
export class ModelRefused extends Error {}

/**
 * https on Hugging Face (`huggingface.co`, its `*.huggingface.co` and
 * `*.hf.co` file hosts), default port, no user name.
 */
export function isModelHostUrl(url: string) {
  const parsed = URL.parse(url);
  if (!parsed) return false;
  const host = parsed.hostname;
  return (
    parsed.protocol === 'https:' &&
    (host === 'huggingface.co' ||
      host.endsWith('.huggingface.co') ||
      host.endsWith('.hf.co')) &&
    !parsed.port &&
    !parsed.username &&
    !parsed.password
  );
}

export const modelFile = (dir: string, model: BuiltinModel) =>
  path.join(dir, model.file);
const partialFile = (dir: string, model: BuiltinModel) =>
  `${modelFile(dir, model)}.partial`;

const sizeOf = async (file: string) => {
  try {
    return (await stat(file)).size;
  } catch {
    return null;
  }
};

/**
 * What is on disk: `ready` (the checked file, by its size: only a checked
 * file takes the name), `paused` with the bytes of a partial file, or
 * `absent`.
 */
export async function modelOnDisk(dir: string, model: BuiltinModel) {
  if ((await sizeOf(modelFile(dir, model))) === model.size)
    return { state: 'ready' as const, received: model.size };
  const partial = (await sizeOf(partialFile(dir, model))) ?? 0;
  return partial > 0
    ? { state: 'paused' as const, received: Math.min(partial, model.size) }
    : { state: 'absent' as const, received: 0 };
}

/** The bytes of `file` so far, into `hash`. */
async function hashFile(file: string, hash: Hash) {
  for await (const chunk of createReadStream(file)) hash.update(chunk);
}

/**
 * `model` into `dir`, resuming a partial file left by a pause. Resolves
 * `ready` once the file is checked and in place, `paused` when `signal`
 * stopped it (the partial file stays), `recorded` in demo mode (nothing
 * fetched). A refusal or a checksum that doesn't match removes the partial
 * file; a network failure keeps it, so Try again resumes.
 */
export async function downloadModel(options: {
  fetcher: ModelFetcher;
  model: BuiltinModel;
  dir: string;
  signal: AbortSignal;
  onProgress?: (received: number) => void;
  onVerifying?: () => void;
}): Promise<'ready' | 'paused' | 'recorded'> {
  const { fetcher, model, dir, signal, onProgress, onVerifying } = options;
  if (!isModelHostUrl(model.url))
    throw new ModelRefused('The model isn’t on Hugging Face.');
  const file = modelFile(dir, model);
  const partial = partialFile(dir, model);
  if ((await sizeOf(file)) === model.size) return 'ready';
  await mkdir(dir, { recursive: true });

  let from = (await sizeOf(partial)) ?? 0;
  if (from > model.size) {
    await rm(partial, { force: true });
    from = 0;
  }
  let hash = createHash('sha256');
  if (from > 0) await hashFile(partial, hash);
  if (signal.aborted) return 'paused';

  let response: Fetched | null;
  try {
    response = await fetcher(model.url, {
      from,
      allowRedirect: isModelHostUrl,
      signal,
    });
  } catch (error) {
    if (signal.aborted) return 'paused';
    throw error;
  }
  if (!response) return 'recorded';
  // All of it was already there.
  if (response.status === 416 && from === model.size) {
    return finish();
  }
  // The server sent the whole file again: start over.
  if (from > 0 && response.status === 200) {
    from = 0;
    hash = createHash('sha256');
  }
  if (response.status !== 200 && response.status !== 206)
    throw new Error(`Hugging Face answered ${response.status}.`);

  const out = await open(partial, from > 0 ? 'a' : 'w');
  let received = from;
  try {
    for await (const chunk of response.body) {
      received += chunk.byteLength;
      if (received > model.size) {
        await rm(partial, { force: true });
        throw new ModelRefused('The model is bigger than Relay expects.');
      }
      hash.update(chunk);
      await out.write(chunk);
      onProgress?.(received);
      if (signal.aborted) break;
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    await out.close();
  }
  if (signal.aborted) return 'paused';
  if (received !== model.size)
    throw new Error('The download stopped before the end.');
  return finish();

  async function finish() {
    onVerifying?.();
    if (hash.digest('hex') !== model.sha256) {
      await rm(partial, { force: true });
      throw new ModelRefused(
        'The download doesn’t match its checksum, so it was removed.',
      );
    }
    await rename(partial, file);
    return 'ready' as const;
  }
}

/** Removes the model and any partial file of it. */
export async function removeModel(dir: string, model: BuiltinModel) {
  await rm(modelFile(dir, model), { force: true });
  await rm(partialFile(dir, model), { force: true });
}
