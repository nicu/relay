import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { app, autoUpdater, net } from 'electron';
import {
  NEW_ISSUE_URL,
  RELEASE_PUBLIC_KEYS,
  RELEASES_REPO,
  isNewerVersion,
  releaseAssetFor,
  releaseUrl,
  updateMethodFor,
  type ReleaseAsset,
  type UpdateMethod,
  type UpdateStatus,
} from '../../shared/updates';
import { errorMessage } from '../../shared/errors';
import type { AppContext } from '../core/context';
import { downloadAsset, fetchSmall, type Fetcher } from '../updates/download';
import { RedirectRefused } from '../outbound/system';
import {
  isPlainName,
  manifestName,
  signatureName,
  type ReleaseManifest,
} from '../updates/manifest';
import { quarantine } from '../updates/quarantine';
import { parseReleases } from '../updates/squirrel';
import {
  manifestEntry,
  UpdateRefused,
  verifyManifest,
} from '../updates/verify';

const LATEST_URL = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
/** Automatic checks: a while after launch, then this often. */
const FIRST_CHECK_MS = 30_000;
const CHECK_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;

/** The release asset this build downloads (`releaseAssetFor`). */
const assetFor = (assets: ReleaseAsset[]) =>
  releaseAssetFor(assets, process.platform, process.arch);

/** How this build takes an update (`updateMethodFor`). */
const methodFor = (asset: ReleaseAsset | undefined) =>
  updateMethodFor(asset, process.platform, app.isPackaged);

/**
 * Updates (docs/updates.md): the latest release of the public releases
 * repository (shared/updates.ts), checked at startup and every few hours
 * while `autoUpdate` is on, and on `updates.check`. Store `app.update` says
 * what was found; nothing downloads until `updates.download`.
 */
export function registerUpdates(context: AppContext) {
  const { commands, stores, appSettings, outbound } = context;
  const version = app.getVersion();

  /**
   * A GET through `outbound.download`, each redirect asked first: an asset
   * may only move between GitHub's hosts. Demo mode records it and
   * downloads nothing.
   */
  const fetcher: Fetcher = async (url, allowRedirect) => {
    const fetched = await outbound
      .download(url, {
        from: 0,
        allowRedirect,
        signal: new AbortController().signal,
      })
      .catch((error: unknown) => {
        throw error instanceof RedirectRefused
          ? new UpdateRefused('The update was redirected away from GitHub.')
          : error;
      });
    if (!fetched) throw new Error('Demo mode downloads no updates.');
    return fetched;
  };
  stores.define('app.update', {
    state: 'idle',
    version,
    latest: null,
    method: methodFor(undefined),
    progress: null,
    file: null,
    checkedAt: null,
    error: null,
    unsigned: RELEASE_PUBLIC_KEYS.length === 0,
  });
  /** What went wrong, kept for the Errors page (docs/data-layer.md › Error log). */
  const failed = (command: string, message: string) =>
    context.errors.record({ source: 'outbound', command, message });
  const update = (change: Partial<UpdateStatus>) =>
    stores.set('app.update', { ...stores.get('app.update'), ...change });
  const toast = (message: string, withDownload = false) =>
    void commands.run(
      'app.toast',
      {
        message,
        action: withDownload
          ? {
              label: 'Download',
              command: 'updates.download',
              params: undefined,
            }
          : undefined,
      },
      null,
    );

  let asset: ReleaseAsset | undefined;
  /** The latest release's files, as its listing gives them. */
  let assets: ReleaseAsset[] = [];
  const assetNamed = (name: string) =>
    assets.find((item) => item.name === name);

  // Windows: Squirrel installs from a folder of the app's own, which holds
  // only what was checked against the signed manifest (downloadSquirrel).
  if (process.platform === 'win32' && app.isPackaged) {
    autoUpdater.on('update-downloaded', () =>
      update({ state: 'ready', progress: 1 }),
    );
    autoUpdater.on('update-not-available', () =>
      update({ state: 'current', latest: null }),
    );
    autoUpdater.on('error', (error) => {
      failed('updates.download', `Squirrel failed: ${errorMessage(error)}`);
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
    let release: {
      tag_name: string;
      html_url: string;
      published_at: string;
      assets: ReleaseAsset[];
    };
    let latest: string;
    try {
      release = (await response.json()) as typeof release;
      if (typeof release?.tag_name !== 'string')
        throw new Error('The latest release names no version.');
      latest = release.tag_name.replace(/^v/i, '');
    } catch (error) {
      failed(
        'updates.check',
        `GitHub’s answer couldn’t be read: ${errorMessage(error)}`,
      );
      update({ state: 'error', error: 'GitHub’s answer couldn’t be read.' });
      return;
    }
    const checkedAt = Date.now();
    if (!isNewerVersion(latest, version)) {
      update({ state: 'current', latest: null, checkedAt });
      if (manual) toast(`Relay ${version} is the latest version.`);
      return;
    }
    assets = Array.isArray(release.assets) ? release.assets : [];
    asset = assetFor(assets);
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
    if (manual || appSettings.get('updates.announced') !== latest) {
      appSettings.set('updates.announced', latest);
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

  /**
   * This platform's signed manifest of the release, checked against the
   * keys this build holds; null when it holds none (an unsigned build, which
   * installs unchecked). Throws `UpdateRefused` for anything else.
   */
  const signedManifest = async (
    latest: string,
  ): Promise<ReleaseManifest | null> => {
    if (!RELEASE_PUBLIC_KEYS.length) return null;
    const name = manifestName(process.platform, process.arch);
    const manifest = assetNamed(name);
    const signature = assetNamed(signatureName(name));
    if (!manifest || !signature)
      throw new UpdateRefused('The update isn’t signed.');
    const [bytes, sig] = await Promise.all([
      fetchSmall(fetcher, manifest.browser_download_url),
      fetchSmall(fetcher, signature.browser_download_url),
    ]);
    return verifyManifest(bytes, sig.toString('utf8'), RELEASE_PUBLIC_KEYS, {
      version: latest,
      platform: process.platform,
      arch: process.arch,
    });
  };
  /** What a file must be: its signed entry, or with no key the size listed. */
  const expectedOf = (manifest: ReleaseManifest | null, from: ReleaseAsset) =>
    manifest ? manifestEntry(manifest, from.name) : { size: from.size };

  /**
   * Progress over files of `total` bytes, one store change per whole
   * percent: `progress(size)` reports one file's fraction.
   */
  const progressOver = (total: number) => {
    let done = 0;
    let shown = 0;
    return (size: number) => (fraction: number) => {
      const progress = Math.floor(((done + fraction * size) / total) * 100);
      if (fraction >= 1) done += size;
      if (progress <= shown) return;
      shown = progress;
      update({ progress: progress / 100 });
    };
  };

  /**
   * The macOS zip, to Downloads: a fresh partial file, checked, flagged for
   * Gatekeeper (quarantine), then given its name.
   */
  const downloadZip = async (
    manifest: ReleaseManifest | null,
    from: ReleaseAsset,
  ) => {
    const name = path.basename(from.name);
    if (!isPlainName(name))
      throw new UpdateRefused('The update’s file name isn’t a plain name.');
    const file = path.join(app.getPath('downloads'), name);
    const expected = expectedOf(manifest, from);
    await downloadAsset({
      fetcher,
      url: from.browser_download_url,
      file,
      expected,
      onProgress: progressOver(expected.size)(expected.size),
      prepare: (partial) => quarantine(partial),
    });
    update({ state: 'ready', progress: 1, file });
    outbound.showItemInFolder(file);
  };

  /**
   * Windows: RELEASES and the packages it names into a fresh folder under
   * userData, each checked, then Squirrel is pointed at that folder (it
   * takes a local path as its feed) and installs from there alone.
   */
  const downloadSquirrel = async (manifest: ReleaseManifest | null) => {
    const releases = assetNamed('RELEASES');
    if (!releases)
      throw new UpdateRefused('The release has no Windows update.');
    const root = path.join(app.getPath('userData'), 'updates');
    await rm(root, { recursive: true, force: true });
    await mkdir(root, { recursive: true });
    const feed = await mkdtemp(path.join(root, 'feed-'));
    const listFile = path.join(feed, 'RELEASES');
    await downloadAsset({
      fetcher,
      url: releases.browser_download_url,
      file: listFile,
      expected: expectedOf(manifest, releases),
    });
    const packages = parseReleases(await readFile(listFile, 'utf8')).map(
      (item) => {
        const from = assetNamed(item.name);
        if (!from)
          throw new UpdateRefused(`${item.name} isn’t in the release.`);
        const expected = expectedOf(manifest, from);
        if (expected.size !== item.size)
          throw new UpdateRefused(
            `RELEASES and the release disagree on ${item.name}.`,
          );
        return { from, expected };
      },
    );
    const progress = progressOver(
      packages.reduce((sum, item) => sum + item.expected.size, 0),
    );
    for (const { from, expected } of packages) {
      await downloadAsset({
        fetcher,
        url: from.browser_download_url,
        file: path.join(feed, from.name),
        expected,
        onProgress: progress(expected.size),
      });
    }
    autoUpdater.setFeedURL({ url: feed });
    autoUpdater.checkForUpdates();
  };

  /** Gets the latest release as this platform takes it, checked first. */
  const download = async (latest: string, method: UpdateMethod) => {
    update({ state: 'downloading', progress: 0, error: null });
    try {
      const manifest = await signedManifest(latest);
      if (method === 'install') await downloadSquirrel(manifest);
      else if (asset) await downloadZip(manifest, asset);
    } catch (error) {
      failed(
        'updates.download',
        `The update was refused or failed: ${errorMessage(error)}`,
      );
      update({
        state: 'error',
        error:
          error instanceof UpdateRefused
            ? `${error.message} It wasn’t installed.`
            : 'The update couldn’t be downloaded.',
      });
    }
  };

  commands.handle('updates.check', () => checkNow(true));

  commands.handle('updates.download', async (_params, origin) => {
    let status = stores.get('app.update');
    if (status.state === 'ready')
      return commands.run('updates.install', undefined, origin.window);
    if (status.state === 'downloading') return;
    if (!status.latest) {
      await checkNow(true);
      status = stores.get('app.update');
      if (!status.latest) return;
    }
    if (
      status.method === 'install' ||
      (status.method === 'download' && asset)
    ) {
      await download(status.latest.version, status.method);
    } else {
      await commands.run(
        'app.openExternal',
        { url: status.latest.url },
        origin.window,
      );
    }
  });

  commands.handle('updates.install', () => {
    const status = stores.get('app.update');
    if (status.state !== 'ready') return;
    if (status.method === 'install') outbound.installUpdate();
    else if (status.file) outbound.showItemInFolder(status.file);
  });

  commands.handle('updates.openReleaseNotes', (_params, origin) =>
    commands.run(
      'app.openExternal',
      { url: releaseUrl(version) },
      origin.window,
    ),
  );

  commands.handle('app.reportIssue', (_params, origin) =>
    commands.run('app.openExternal', { url: NEW_ISSUE_URL }, origin.window),
  );

  // Automatic checks: packaged builds only, while the preference is on.
  if (!app.isPackaged) return;
  const automatic = () => {
    if (!stores.get('app.preferences').autoUpdate) return;
    checkNow(false).catch((error: unknown) => {
      failed('updates.check', errorMessage(error));
      update({ state: 'error', error: 'The update check failed.' });
    });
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
