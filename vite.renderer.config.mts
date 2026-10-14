import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The renderer's Content Security Policy: our own bundle only, no remote
 * scripts, frames or connections. Images come from the bundle, attachments
 * (`jira-attachment:`, served by main) and Jira's avatar hosts; videos from
 * attachments only. Dev adds
 * what Vite's HMR needs: its inline preamble and websocket.
 */
function contentSecurityPolicy(dev: boolean) {
  return [
    "default-src 'self'",
    `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    [
      "img-src 'self' data: jira-attachment:",
      // Avatars: Atlassian's, Gravatar's, and Gravatar's fallback images.
      'https://*.atl-paas.net https://*.atlassian.net',
      'https://secure.gravatar.com https://*.wp.com',
    ].join(' '),
    "font-src 'self' data:",
    `connect-src 'self'${dev ? ' ws://localhost:* http://localhost:*' : ''}`,
    'media-src jira-attachment:',
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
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

// https://vitejs.dev/config
export default defineConfig(({ command }) => ({
  plugins: [react(), csp(command === 'serve')],
}));
