// Relay's data process (docs/data-layer.md › Read worker), forked by
// features/read-worker.ts, built to .vite/build/read-worker.cjs. It answers
// windows' reads on their own ports from a read-only connection to the
// app's database, so parsing what's stored never holds main up. It never
// writes, never reaches Jira, and holds no secrets.

import type { MessagePortMain } from 'electron';
import type { PortRead } from '../../shared/data/read-worker';
import { openReadConnection } from '../db/database';
import type { FromReadWorker, ToReadWorker } from './protocol';
import {
  createWorkerQueries,
  DEFAULT_READ_CONTEXT,
  type ReadContext,
} from './registry';
import { serveRead } from './serve';

const parent = process.parentPort;
const tell = (message: FromReadWorker) => parent.postMessage(message);

let context: ReadContext = DEFAULT_READ_CONTEXT;
let queries: ReturnType<typeof createWorkerQueries> | null = null;
/** Ports that came before the database: served once it's open. */
const early: MessagePortMain[] = [];

const serve = (port: MessagePortMain) => {
  port.on('message', ({ data }: { data: PortRead }) => {
    if (!queries) return;
    port.postMessage(serveRead(queries, data, tell));
  });
  port.start();
};

parent.on(
  'message',
  ({ data, ports }: { data: ToReadWorker; ports: MessagePortMain[] }) => {
    switch (data.type) {
      case 'open':
        context = data.context;
        queries = createWorkerQueries(
          openReadConnection(data.file),
          () => context,
        );
        for (const port of early.splice(0)) serve(port);
        return;
      case 'context':
        context = data.context;
        return;
      case 'port':
        for (const port of ports) {
          if (queries) serve(port);
          else early.push(port);
        }
        return;
    }
  },
);
