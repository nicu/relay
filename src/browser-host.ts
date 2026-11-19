// The browser extension's native host as its own script, for dev builds:
// its launcher runs it with the Electron binary and ELECTRON_RUN_AS_NODE=1.
// Packaged builds disable that fuse and run `Relay --browser-host` instead
// (src/main.ts). docs/plans/browser-bridge.md › Transport.

import { browserSocketPath, runBrowserHost } from './main/browser/host';
import { resolveUserData } from './main/mcp/bridge';

runBrowserHost({
  // A test's own socket (e2e/flows/browser-extension.spec.ts); Relay's else.
  socketPath:
    process.env.RELAY_BROWSER_SOCKET ?? browserSocketPath(resolveUserData()),
  exit: (code) => process.exit(code),
});
