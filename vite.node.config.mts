import { defineConfig } from 'vite';

// Preload and the two stdio bridges (src/mcp-bridge.ts, src/browser-host.ts):
// Forge's base as it is. It keeps Electron and node: built-ins outside,
// builds CommonJS to .vite/build, and names each file after its entry in
// forge.config.mts (`[name].cjs`). Main adds one external (vite.main.config.mts),
// the utility processes build to one file each (vite.process.config.mts).
// https://vitejs.dev/config
export default defineConfig({});
