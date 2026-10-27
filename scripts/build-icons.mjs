// Renders the app's raster icons from assets/icons/*.svg (the logo's
// source): `npm run icons`. Runs in Electron, whose Chromium draws the SVGs;
// macOS's iconutil packs the .icns.
//
//   icon.svg            → icon.png (512), icon.ico (16–256)
//   icon-macos.svg      → icon-macos.png (1024), icon.icns (16–1024)
//   tray/tray-template.svg → tray/trayTemplate.png (16), @2x (32)
//
// The logo is a black tile with a white ticket. icon.icon, the same for
// macOS 26 and later, is its own source: Icon Composer opens it, and
// packaging compiles it.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { app, BrowserWindow } from 'electron';

const icons = path.resolve(import.meta.dirname, '../assets/icons');
const svg = (name) => readFileSync(path.join(icons, name), 'utf8');

/** PNG bytes of an SVG drawn at `size` square, in a hidden window. */
async function render(win, source, size) {
  const base64 = await win.webContents.executeJavaScript(`
    (async () => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(
        Buffer.from(source).toString('base64'),
      )};
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ${size};
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, ${size}, ${size});
      return canvas.toDataURL('image/png').split(',')[1];
    })()
  `);
  return Buffer.from(base64, 'base64');
}

/** A Windows .ico holding PNG images (Vista and later read them). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const at = 6 + 16 * index;
    header.writeUInt8(size >= 256 ? 0 : size, at);
    header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.png)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<meta charset="utf-8">');

  const icon = svg('icon.svg');
  const macos = svg('icon-macos.svg');
  const tray = svg('tray/tray-template.svg');

  writeFileSync(path.join(icons, 'icon.png'), await render(win, icon, 512));
  writeFileSync(
    path.join(icons, 'icon-macos.png'),
    await render(win, macos, 1024),
  );
  writeFileSync(
    path.join(icons, 'tray/trayTemplate.png'),
    await render(win, tray, 16),
  );
  writeFileSync(
    path.join(icons, 'tray/trayTemplate@2x.png'),
    await render(win, tray, 32),
  );

  const icoImages = [];
  for (const size of [16, 24, 32, 48, 64, 128, 256])
    icoImages.push({ size, png: await render(win, icon, size) });
  writeFileSync(path.join(icons, 'icon.ico'), ico(icoImages));

  // iconutil wants an .iconset folder of fixed names.
  const work = mkdtempSync(path.join(tmpdir(), 'icons-'));
  const iconset = path.join(work, 'icon.iconset');
  execFileSync('mkdir', ['-p', iconset]);
  for (const size of [16, 32, 128, 256, 512]) {
    writeFileSync(
      path.join(iconset, `icon_${size}x${size}.png`),
      await render(win, macos, size),
    );
    writeFileSync(
      path.join(iconset, `icon_${size}x${size}@2x.png`),
      await render(win, macos, size * 2),
    );
  }
  execFileSync('iconutil', [
    '-c',
    'icns',
    iconset,
    '-o',
    path.join(icons, 'icon.icns'),
  ]);
  rmSync(work, { recursive: true, force: true });

  console.log('Icons written to assets/icons.');
  app.quit();
});
