import { defineConfig } from 'vite';

// The stdio bridge (src/mcp-bridge.ts): plain Node, no dependencies beyond
// node: built-ins. Built to .vite/build/mcp-bridge.cjs.
// https://vitejs.dev/config
export default defineConfig({});
