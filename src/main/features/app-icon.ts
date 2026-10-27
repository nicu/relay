import {
  app,
  nativeImage,
  WebContentsView,
  type NativeImage,
  type WebContents,
} from 'electron';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import iconSvg from '../../../assets/icons/icon.svg?raw';
import dockSvg from '../../../assets/icons/icon-macos.svg?raw';
import type { AppContext } from '../core/context';

/** A colour picker sends many seeds a second; the icon follows the last. */
const SETTLE_MS = 300;

/**
 * The logo (black and white in assets/icons) in the theme's colour, as
 * tokens.css draws the in-app mark (`--mark-bg`, `--mark-ink`,
 * `--mark-spark`): the seed, its ticket white on a mid or deep seed and a
 * dark shade of its hue on a light one, the spark leaning `seedMix` toward the
 * seed. The SVGs name their parts by class; a style sheet beats their own
 * colours.
 */
function tinted(svg: string, seed: string, seedMix: number) {
  const ink = `oklch(from ${seed} clamp(0.24, (0.68 - l) * 1000, 1) clamp(0, (l - 0.68) * 1000, 0.045) h)`;
  const spark = `color-mix(in oklch, #f2c94c, ${seed} ${seedMix}%)`;
  const style = `<style>.tile{fill:${seed}}.ticket{fill:${ink}}.check{stroke:${seed}}.spark{fill:${spark};stroke:${seed}}</style>`;
  return svg.replace(/(<svg[^>]*>)/, `$1${style}`);
}

/** PNG bytes of an SVG drawn at `size` square (as scripts/build-icons.mjs). */
async function render(contents: WebContents, svg: string, size: number) {
  const base64 = (await contents.executeJavaScript(`
    (async () => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(
        Buffer.from(svg).toString('base64'),
      )};
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ${size};
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, ${size}, ${size});
      return canvas.toDataURL('image/png').split(',')[1];
    })()
  `)) as string;
  return Buffer.from(base64, 'base64');
}

/**
 * While Relay runs, the Dock icon (macOS) and window icons (Windows, Linux)
 * take the theme's colour (preferences `seed`, `surfaces`; off with
 * `tintAppIcon`), from startup and on every change. The image in use is kept in userData/app-icon, so a
 * restart shows it at once. While Relay isn't running the system shows the
 * bundle's black and white icon (icon.icon on macOS 26 and later).
 */
export function registerAppIcon(context: AppContext) {
  const { stores, windows } = context;
  const dir = path.join(app.getPath('userData'), 'app-icon');
  const darwin = process.platform === 'darwin';

  const look = () => {
    const prefs = stores.get('app.preferences');
    return {
      tint: prefs.tintAppIcon,
      seed: prefs.seed,
      seedMix: prefs.surfaces === 'tinted' ? 12 : 0,
    };
  };
  const keyOf = ({ tint, seed, seedMix }: ReturnType<typeof look>) =>
    tint ? `${seed.slice(1)}-${seedMix}` : 'plain';

  const apply = (image: NativeImage) => {
    if (darwin) app.dock?.setIcon(image);
    else windows.setIcon(image);
  };

  const fromCache = (key: string) => {
    const image = nativeImage.createFromPath(path.join(dir, `${key}.png`));
    return image.isEmpty() ? undefined : image;
  };

  // Drawn in a page of its own that is no window, so closing it never
  // counts as the last window closing (Windows, Linux quit then).
  const draw = async ({ tint, seed, seedMix }: ReturnType<typeof look>) => {
    const { webContents } = new WebContentsView({
      webPreferences: { sandbox: true },
    });
    try {
      await webContents.loadURL('data:text/html,<meta charset="utf-8">');
      // The Dock wants the macOS variant (its standard padding), Retina size.
      if (!tint) return await render(webContents, iconSvg, 256);
      return darwin
        ? await render(webContents, tinted(dockSvg, seed, seedMix), 1024)
        : await render(webContents, tinted(iconSvg, seed, seedMix), 256);
    } finally {
      webContents.close();
    }
  };

  let shown = '';
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  const update = () => {
    const wanted = look();
    const key = keyOf(wanted);
    running = running.then(async () => {
      if (key !== keyOf(look())) return;
      if (!wanted.tint) {
        // Untinted: the bundle's icon, unless one was set since launch.
        // macOS takes it back from an empty image; a window keeps the icon it was given, so it gets the plain
        // logo.
        if (shown) {
          if (darwin) app.dock?.setIcon(nativeImage.createEmpty());
          else {
            const png = await draw(wanted).catch(() => undefined);
            if (png) windows.setIcon(nativeImage.createFromBuffer(png));
          }
        }
        shown = key;
        return;
      }
      const cached = fromCache(key);
      if (cached) {
        apply(cached);
      } else {
        const png = await draw(wanted).catch((error: unknown) => {
          console.error('App icon: could not draw', error);
          return undefined;
        });
        if (!png || key !== keyOf(look())) return;
        // One image kept: the one in use.
        mkdirSync(dir, { recursive: true });
        for (const file of readdirSync(dir)) {
          rmSync(path.join(dir, file), { force: true });
        }
        writeFileSync(path.join(dir, `${key}.png`), png);
        apply(nativeImage.createFromBuffer(png));
      }
      shown = key;
    });
  };

  update();

  stores.subscribe((id) => {
    if (id !== 'app.preferences' || keyOf(look()) === shown) return;
    clearTimeout(timer);
    timer = setTimeout(update, SETTLE_MS);
  });

  app.on('will-quit', () => clearTimeout(timer));
}
