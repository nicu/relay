// Relay's data process (docs/data-layer.md › Read worker), forked by
// features/read-worker.ts, built to .vite/build/read-worker.cjs. It answers
// windows' reads on their own ports from a read-only connection to the
// app's database, so parsing what's stored never holds main up. It never
// writes, never reaches Jira, and holds no secrets.

import type { MessagePortMain } from 'electron';
import { shiftClock } from '../../shared/demo-clock';
import type { PortRead } from '../../shared/data/read-worker';
import { parentPort, processEnd } from '../core/channel';
import { openReadConnection } from '../db/database';
import { READ_CHANNEL } from './protocol';
import {
  createWorkerQueries,
  DEFAULT_READ_CONTEXT,
  type ReadContext,
} from './registry';
import { serveRead } from './serve';

// The demo's clock (RELAY_DEMO_NOW): main's "now" as it forked this, so
// what's due today here is what's due in main and its windows.
const demoNow = Number(process.env.RELAY_DEMO_NOW_MS);
if (demoNow > 0) shiftClock(demoNow, globalThis);

let context: ReadContext = DEFAULT_READ_CONTEXT;
let queries: ReturnType<typeof createWorkerQueries> | null = null;
/** Ports that came before the database: served once it's open. */
const early: MessagePortMain[] = [];

const serve = (port: MessagePortMain) => {
  port.on('message', ({ data }: { data: PortRead }) => {
    if (!queries) return;
    port.postMessage(serveRead(queries, data, main.tell));
  });
  port.start();
};

const main = processEnd(
  READ_CHANNEL,
  parentPort(process.parentPort),
  {},
  {
    open: ({ file, context: given }) => {
      context = given;
      queries = createWorkerQueries(openReadConnection(file), () => context);
      for (const port of early.splice(0)) serve(port);
    },
    context: ({ context: given }) => {
      context = given;
    },
    port: (_window, ports) => {
      for (const port of ports as MessagePortMain[]) {
        if (queries) serve(port);
        else early.push(port);
      }
    },
  },
);
