import { createWriteStream, existsSync, statSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { app, autoUpdater, net, shell } from 'electron';
import {
  NEW_ISSUE_URL,
  RELEASES_REPO,
  isNewerVersion,
  releaseUrl,
  type UpdateMethod,
  type UpdateStatus,
} from '../../shared/updates';
import type { AppContext } from '../core/context';

const LATEST_URL = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
/** Automatic checks: a while after launch, then this often. */
const FIRST_CHECK_MS = 30_000;
const CHECK_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;

interface ReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

/** The release asset this platform downloads: the macOS zip for its CPU. */
const assetFor = (assets: ReleaseAsset[]) =>
  process.platform === 'darwin'
    ? assets.find(
        (asset) =>
          asset.name.endsWith('.zip') &&
          asset.name.includes(`-darwin-${process.arch}-`),
      )
    : undefined;

/**
 * How this build takes an update. Squirrel.Windows installs in place;
 * Squirrel.Mac needs a Developer ID signature, which builds don't have yet,
 * so macOS gets the zip; Linux packages update through the release page.
 */
function methodFor(asset: ReleaseAsset | undefined): UpdateMethod {
  if (process.platform === 'win32' && app.isPackaged) return 'install';
  if (asset) return 'download';
  return 'page';
}

/**
 * Updates (docs/updates.md): the latest release of the public releases
 * repository (shared/updates.ts), checked at startup and every few hours
 * while `autoUpdate` is on, and on `updates.check`. Store `app.update` says
 * what was found; nothing downloads until `updates.download`.
 */
export function registerUpdates(context: AppContext) {
  const { commands, stores, settings } = context;
  const version = app.getVersion();
  stores.define('app.update', {
    state: 'idle',
    version,
    latest: null,
    method: methodFor(undefined),
    progress: null,
    file: null,
    checkedAt: null,
    error: null,
  });
  const update = (change: Partial<UpdateStatus>) =>
    stores.set('app.update', { ...stores.get('app.update'), ...change });
  const toast = (message: string, withDownload = false) =>
    void commands.run('app.toast', {
      message,
      action: withDownload
        ? { label: 'Download', command: 'updates.download', params: undefined }
        : undefined,
    });

  let asset: ReleaseAsset | undefined;

  // Windows: Squirrel reads the same releases through Electron's update
  // service, which serves the RELEASES file and packages of a public repo.
  if (process.platform === 'win32' && app.isPackaged) {
    autoUpdater.setFeedURL({
      url: `https://update.electronjs.org/${RELEASES_REPO}/${process.platform}-${process.arch}/${version}`,
    });
    autoUpdater.on('update-downloaded', () =>
      update({ state: 'ready', progress: 1 }),
    );
    autoUpdater.on('update-not-available', () =>
      update({ state: 'current', latest: null }),
    );
    autoUpdater.on('error', (error) => {
      console.warn('[updates] Squirrel failed', error);
      update({ state: 'error', error: 'The update couldn’t be downloaded.' });
    });
  }

  let checking: Promise<void> | null = null;
  const check = async (manual: boolean) => {
    const before = stores.get('app.update').state;
    // A download under way or done stays; a check can't improve on it.
    if (before === 'downloading' || before === 'ready') return;
    update({ state: 'checking', error: null });
    let response: Response;
    try {
      response = await net.fetch(LATEST_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `Relay/${version}`,
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      update({ state: 'error', error: 'Can’t reach GitHub.' });
      return;
    }
    // No release published yet: nothing newer than this.
    if (response.status === 404) {
      update({ state: 'current', latest: null, checkedAt: Date.now() });
      if (manual) toast(`Relay ${version} is the latest version.`);
      return;
    }
    if (!response.ok) {
      update({
        state: 'error',
        error:
          response.status === 403 || response.status === 429
            ? 'GitHub asked to wait. Try again in an hour.'
            : `GitHub answered ${response.status}.`,
      });
      return;
    }
    const release = (await response.json()) as {
      tag_name: string;
      html_url: string;
      published_at: string;
      assets: ReleaseAsset[];
    };
    const latest = release.tag_name.replace(/^v/i, '');
    const checkedAt = Date.now();
    if (!isNewerVersion(latest, version)) {
      update({ state: 'current', latest: null, checkedAt });
      if (manual) toast(`Relay ${version} is the latest version.`);
      return;
    }
    asset = assetFor(release.assets);
    update({
      state: 'available',
      latest: {
        version: latest,
        url: release.html_url,
        publishedAt: release.published_at,
      },
      method: methodFor(asset),
      checkedAt,
    });
    // Found by a timer: said once per version, not at every launch.
    if (manual || settings.get('updates.announced') !== latest) {
      settings.set('updates.announced', latest);
      toast(`Relay ${latest} is available.`, true);
    }
  };
  /** One check at a time; a request during one waits for it. */
  const checkNow = async (manual: boolean) => {
    while (checking) await checking;
    checking = check(manual).finally(() => {
      checking = null;
    });
    await checking;
  };

  /** The macOS zip, to Downloads, through a partial file renamed when whole. */
  const download = async (from: ReleaseAsset) => {
    const file = path.join(app.getPath('downloads'), from.name);
    if (existsSync(file) && statSync(file).size === from.size) {
      update({ state: 'ready', progress: 1, file });
      return;
    }
    const partial = `${file}.download`;
    update({ state: 'downloading', progress: 0, error: null });
    try {
      const response = await net.fetch(from.browser_download_url);
      if (!response.ok || !response.body) {
        throw new Error(`GitHub answered ${response.status}.`);
      }
      const total = Number(response.headers.get('content-length')) || 0;
      const out = createWriteStream(partial);
      const reader = response.body.getReader();
      let received = 0;
      let shown = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (!out.write(value)) {
          await new Promise((resolve) => out.once('drain', resolve));
        }
        // A store change per whole percent, not per chunk.
        const progress = total ? Math.floor((received / total) * 100) : 0;
        if (progress > shown) {
          shown = progress;
          update({ progress: progress / 100 });
        }
      }
      await new Promise<void>((resolve, reject) =>
        out.end((error?: Error | null) => (error ? reject(error) : resolve())),
      );
      await rename(partial, file);
      update({ state: 'ready', progress: 1, file });
      shell.showItemInFolder(file);
    } catch (error) {
      console.warn('[updates] download failed', error);
      await rm(partial, { force: true });
      update({ state: 'error', error: 'The update couldn’t be downloaded.' });
    }
  };

  commands.handle('updates.check', () => checkNow(true));

  commands.handle('updates.download', async () => {
    let status = stores.get('app.update');
    if (status.state === 'ready')
      return commands.run('updates.install', undefined);
    if (status.state === 'downloading') return;
    if (!status.latest) {
      await checkNow(true);
      status = stores.get('app.update');
      if (!status.latest) return;
    }
    if (status.method === 'install') {
      update({ state: 'downloading', progress: null, error: null });
      autoUpdater.checkForUpdates();
    } else if (status.method === 'download' && asset) {
      await download(asset);
    } else {
      await commands.run('app.openExternal', { url: status.latest.url });
    }
  });

  commands.handle('updates.install', () => {
    const status = stores.get('app.update');
    if (status.state !== 'ready') return;
    if (status.method === 'install') autoUpdater.quitAndInstall();
    else if (status.file) shell.showItemInFolder(status.file);
  });

  commands.handle('updates.openReleaseNotes', () =>
    commands.run('app.openExternal', { url: releaseUrl(version) }),
  );

  commands.handle('app.reportIssue', () =>
    commands.run('app.openExternal', { url: NEW_ISSUE_URL }),
  );

  // Automatic checks: packaged builds only, while the preference is on.
  if (!app.isPackaged) return;
  const automatic = () => {
    if (stores.get('app.preferences').autoUpdate) void checkNow(false);
  };
  setTimeout(automatic, FIRST_CHECK_MS).unref();
  setInterval(automatic, CHECK_MS).unref();
  let on = stores.get('app.preferences').autoUpdate;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = stores.get('app.preferences').autoUpdate;
    if (next && !on) automatic();
    on = next;
  });
}
