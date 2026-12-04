// HTML printed to PDF (docs/plugins.md › Files), or drawn as a picture (a
// setting's previews): a plugin's page, which Relay didn't write, rendered
// in a hidden window that can do nothing but draw it. No script, no network (its session lets through only the page's
// own data: URLs), no preload, sandboxed; hardenEveryContents keeps it
// from navigating and from asking for anything, as every contents.

import { BrowserWindow, session } from 'electron';

/** In memory (no `persist:`): nothing it draws is kept. */
const PARTITION = 'relay-print';
/** Chromium's longest URL: the page goes in one. */
const MAX_URL = 2 * 1024 * 1024;

let printing: Electron.Session | undefined;
function printSession() {
  if (printing) return printing;
  printing = session.fromPartition(PARTITION);
  printing.webRequest.onBeforeRequest((details, callback) =>
    callback({ cancel: !details.url.startsWith('data:') }),
  );
  return printing;
}

/** A hidden window that can only draw `html`, handed to `then`, then gone. */
async function drawn<T>(
  html: string,
  size: { width: number; height: number } | null,
  then: (contents: Electron.WebContents) => Promise<T>,
): Promise<T> {
  const url = `data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`;
  if (url.length > MAX_URL)
    throw new Error('The page is too large to print (over about 1.5 MB).');
  const window = new BrowserWindow({
    show: false,
    ...(size ? { ...size, useContentSize: true } : {}),
    webPreferences: {
      session: printSession(),
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      // A picture is taken off screen: a hidden window paints nothing.
      offscreen: !!size,
    },
  });
  try {
    await window.webContents.loadURL(url);
    return await then(window.webContents);
  } finally {
    window.destroy();
  }
}

/** The page as a PDF: A4 unless its CSS `@page` says otherwise, backgrounds kept. */
export const printPdf = (html: string): Promise<Uint8Array> =>
  drawn(html, null, (contents) =>
    contents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    }),
  );

/** An A4 page (210 × 297 mm at 96 dpi), drawn at twice that: its picture is this. */
const A4 = { width: 794, height: 1123 };
const SCALE = 2;

/**
 * The page's first A4 as a PNG, twice the pixels (a preview the viewer
 * zooms into).
 */
export const pagePicture = (html: string): Promise<Uint8Array> =>
  drawn(
    html,
    { width: A4.width * SCALE, height: A4.height * SCALE },
    async (contents) => {
      contents.setZoomFactor(SCALE);
      // Drawn: a frame after it loads, at the zoom just set.
      await new Promise((done) => setTimeout(done, 150));
      const image = await contents.capturePage();
      return image.toPNG();
    },
  );
