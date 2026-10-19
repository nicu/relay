// The stdio bridge as its own script, for dev builds: Claude Desktop runs it
// with the Electron binary and ELECTRON_RUN_AS_NODE=1. Packaged builds disable
// that fuse and run `Relay --mcp-bridge` instead (src/main.ts).

import { resolveUserData, runMcpBridge } from './main/mcp/bridge';

runMcpBridge({
  userData: resolveUserData(),
  // The old name's variable, for clients set up before the rename.
  token: process.env.RELAY_MCP_TOKEN ?? process.env.JIRA_ASSISTANT_MCP_TOKEN,
  exit: (code) => process.exit(code),
});
