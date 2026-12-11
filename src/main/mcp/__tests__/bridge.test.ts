// @vitest-environment node
import { createServer, type Server } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import {
  NONCE_HEADER,
  PORT_FILE,
  PROOF_HEADER,
  PROOF_PATH,
  proofOf,
  runMcpBridge,
} from '../bridge';

// The stdio bridge (docs/mcp-server.md): once the AI app closes stdin, a
// call Relay never answers is dropped after the drain, and the bridge exits.

let server: Server | undefined;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
});

/** A Relay that proves its key, then never answers a call. */
async function silentRelay(key: string) {
  server = createServer((request, response) => {
    if (request.url === PROOF_PATH) {
      const nonce = String(request.headers[NONCE_HEADER]);
      response.setHeader(PROOF_HEADER, proofOf(key, nonce));
      response.end();
    }
    // Anything else hangs.
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return typeof address === 'object' && address ? address.port : 0;
}

describe('the MCP bridge', () => {
  it('exits after stdin closes even while a call hangs', async () => {
    const key = 'k';
    const port = await silentRelay(key);
    const userData = mkdtempSync(path.join(tmpdir(), 'relay-bridge-'));
    writeFileSync(
      path.join(userData, PORT_FILE),
      JSON.stringify({ port, pid: process.pid, key }),
    );
    const input = new PassThrough();
    const exited = new Promise<number>((exit) =>
      runMcpBridge({
        userData,
        token: 't',
        exit,
        input,
        output: new PassThrough(),
        drainMs: 50,
      }),
    );
    input.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    input.end();
    await expect(exited).resolves.toBe(0);
  });
});
