import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import type { AttachmentVariant } from '../../shared/attachments';
import { keepWindow, type Preferences } from '../../shared/settings';
import { filesToKeep } from './bytes';

export const MB = 1024 * 1024;
/** The cache is checked against the limits this long after a write. */
export const PRUNE_DELAY = 30_000;
/** A download in progress: never counted, served or cleared. */
export const PART = '.part';
/** A video too big for the cache plays from a temporary file, removed once unwatched this long. */
const TEMP_KEEP = 60 * 60 * 1000;

/** Deletes a file; false when it can't go now (on Windows, while it plays). */
const removeFile = (file: string) => {
  try {
    rmSync(file, { force: true });
    return true;
  } catch {
    return false;
  }
};

/**
 * Cached files in `folder`; their modified time is when they were last
 * viewed. Downloads in progress aren't listed.
 */
function scan(folder: string) {
  const files: { file: string; size: number; viewedAt: number }[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(folder);
  } catch {
    return files;
  }
  for (const name of names) {
    if (name.endsWith(PART)) continue;
    try {
      const stat = statSync(path.join(folder, name));
      if (stat.isFile()) {
        files.push({
          file: path.join(folder, name),
          size: stat.size,
          viewedAt: stat.mtimeMs,
        });
      }
    } catch {
      // Deleted meanwhile.
    }
  }
  return files;
}

export type AttachmentCache = ReturnType<typeof createAttachmentCache>;

/**
 * The disk cache in the account folder, and the temporary videos under it.
 * It follows the Data settings: keep for, size limit, on or off.
 */
export function createAttachmentCache({
  dir,
  prefs,
  changed,
}: {
  dir: string;
  prefs: () => Preferences;
  /** The cache's size changed: Settings shows it. */
  changed: () => void;
}) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Videos too big for the cache, while they're watched. Never kept across
  // launches.
  const tempDir = path.join(dir, 'playing');
  const dropTemp = () => {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // In use (Windows): the next launch tries again.
    }
  };
  dropTemp();
  mkdirSync(tempDir, { recursive: true, mode: 0o700 });

  const remove = (
    keep: (entry: { size: number; viewedAt: number }) => boolean,
  ) => {
    let removed = 0;
    for (const entry of scan(dir)) {
      if (keep(entry)) continue;
      if (removeFile(entry.file)) removed++;
    }
    if (removed > 0) changed();
  };

  /** Temporary videos not watched since `before`. */
  const removeTemp = (before: number) => {
    for (const entry of scan(tempDir)) {
      if (entry.viewedAt < before) removeFile(entry.file);
    }
  };

  /** Applies the settings: nothing unviewed past "Keep history for", nothing over the limit. */
  const prune = () => {
    removeTemp(Date.now() - TEMP_KEEP);
    const { cacheAttachments, attachmentsMaxMB } = prefs();
    if (!cacheAttachments) return remove(() => false);
    const oldest = Date.now() - keepWindow(prefs());
    // Newest views first: what fits under the limit stays.
    const files = scan(dir).sort((a, b) => b.viewedAt - a.viewedAt);
    const keep = filesToKeep(files, oldest, attachmentsMaxMB * MB);
    let removed = 0;
    for (const entry of files) {
      if (keep.has(entry)) continue;
      if (removeFile(entry.file)) removed++;
    }
    if (removed > 0) changed();
  };

  /** For timers: a failure is logged, never thrown. */
  const pruneSafely = () => {
    try {
      prune();
    } catch (error) {
      console.warn('Attachment cache could not be pruned:', error);
    }
  };

  let pruneTimer: ReturnType<typeof setTimeout> | undefined;

  return {
    dropTemp,
    remove,
    pruneSafely,
    pruneSoon() {
      pruneTimer ??= setTimeout(() => {
        pruneTimer = undefined;
        pruneSafely();
        changed();
      }, PRUNE_DELAY);
    },
    /** `<id>-<variant>`: built from a numeric id only, so never a path. */
    fileOf: (id: string, variant: AttachmentVariant) =>
      path.join(dir, `${id}-${variant}`),
    /** Where a video too big for the cache plays from. */
    tempFile: (id: string) => path.join(tempDir, id),
    clearAll() {
      remove(() => false);
      removeTemp(Infinity);
    },
    /** What the cache holds on disk. */
    stats() {
      const files = scan(dir);
      return {
        bytes: files.reduce((sum, entry) => sum + entry.size, 0),
        files: files.length,
      };
    },
  };
}
