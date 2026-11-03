// Renders the app's raster icons from assets/icons/*.svg (the logo's
// source): `npm run icons`, on any system. Runs in Electron, whose Chromium
// draws the SVGs; the .ico and .icns are written here, PNGs inside.
//
//   icon.svg            → icon.png (512), icon.ico (16–256),
//                         website/static/img/icon.png (the docs' favicon)
//   icon-macos.svg      → icon-macos.png (1024), icon.icns (16–1024)
//   tray/tray-template.svg → tray/trayTemplate.png (16), @2x (32)
//
// The logo is a black tile with a white ticket and a black arrow (the issue
// passed on), in black and white everywhere. icon.icon, the same for
// macOS 26 and later, is its own source: Icon Composer opens it, and
// packaging compiles it.

import { readFileSync, writeFileSync } from 'node:fs';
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

/**
 * The .icns entries macOS reads, each a PNG: the 1x sizes, then the Retina
 * ones (16@2x is 32 pixels, and so on), as iconutil writes them.
 */
const ICNS_TYPES = [
  ['icp4', 16],
  ['icp5', 32],
  ['icp6', 64],
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
  ['ic10', 1024],
  ['ic11', 32],
  ['ic12', 64],
  ['ic13', 256],
  ['ic14', 512],
];

/** A macOS .icns: its header, then each entry's type, length and PNG. */
function icns(images) {
  const entries = images.map(({ type, png }) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(8 + png.length, 4);
    return Buffer.concat([head, png]);
  });
  const header = Buffer.alloc(8);
  header.write('icns', 0, 'ascii');
  header.writeUInt32BE(8 + entries.reduce((sum, e) => sum + e.length, 0), 4);
  return Buffer.concat([header, ...entries]);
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

  const icnsImages = [];
  for (const [type, size] of ICNS_TYPES)
    icnsImages.push({ type, png: await render(win, macos, size) });
  writeFileSync(path.join(icons, 'icon.icns'), icns(icnsImages));

  // The docs site's favicon and navbar logo are the app's icon.
  writeFileSync(
    path.resolve(icons, '../../website/static/img/icon.png'),
    await render(win, icon, 512),
  );

  console.log('Icons written to assets/icons and website/static/img.');
  app.quit();
});
