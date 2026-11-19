import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { licenses } from './scripts/vite-licenses.mts';

/**
 * The renderer's Content Security Policy: our own bundle only, no remote
 * scripts, frames or connections. Images come from the bundle and from main:
 * attachments (`jira-attachment:`) and avatars (`jira-avatar:`, which main
 * fetches from Jira's avatar hosts and caches). A scheme missing here is
 * blocked in the renderer before main ever sees the request. Videos come
 * from attachments only. Styles come from the bundle's stylesheets; React's
 * `style={}` sets properties through the CSSOM, which the CSP doesn't govern,
 * so nothing needs inline styles (TipTap's injected rules are in our CSS).
 * Dev adds what Vite's HMR needs: its inline preamble and injected styles,
 * websocket, and the blob worker that pings for the server after a disconnect.
 */
function contentSecurityPolicy(dev: boolean) {
  return [
    "default-src 'self'",
    `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    `style-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    "img-src 'self' data: jira-attachment: jira-avatar: relay-capture:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? ' ws://localhost:* http://localhost:*' : ''}`,
    'media-src jira-attachment: relay-capture:',
    "object-src 'none'",
    "frame-src 'none'",
    `worker-src ${dev ? 'blob:' : "'none'"}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

const csp = (dev: boolean): Plugin => ({
  name: 'content-security-policy',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: contentSecurityPolicy(dev),
      },
      injectTo: 'head-prepend',
    },
  ],
});

/**
 * Folders in the project that aren't the renderer's source: the dev server
 * watches the whole root, and walking these (worktrees under .claude above
 * all, tens of thousands of files) held `npm start`'s window up for a minute.
 */
const NOT_WATCHED = ['.claude', '.demo', 'website', 'reference', 'out'].map(
  (folder) => `**/${folder}/**`,
);

// https://vitejs.dev/config
export default defineConfig(({ command }) => ({
  plugins: [react(), csp(command === 'serve'), licenses()],
  server: { watch: { ignored: NOT_WATCHED } },
}));
