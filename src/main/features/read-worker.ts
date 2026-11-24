import path from 'node:path';
import {
  app,
  ipcMain,
  MessageChannelMain,
  utilityProcess,
  webContents,
  type WebContents,
} from 'electron';
import {
  READ_PORT_ASK_CHANNEL,
  READ_PORT_CHANNEL,
  READ_PORT_LOST_CHANNEL,
} from '../../shared/data/read-worker';
import { keepWindow } from '../../shared/settings';
import type { AppContext } from '../core/context';
import { errorRefs } from '../errors/log';
import { createReadWorker, type ReadProcess } from '../reads/host';
import type { ReadContext } from '../reads/registry';
import type { SyncEngine } from '../sync/engine';
import { isAppUrl } from '../windows/app-url';
import { ipcSender } from '../windows/ipc-sender';

/**
 * Relay's data process (docs/data-layer.md › Read worker): windows read the
 * heavy queries from it on ports of their own, so parsing what's stored
 * never holds main up. Main hands each app page a port when it loads,
 * tells the worker the preferences it reads, and refreshes what windows
 * read there as it does for its own reads.
 */
export function registerReadWorker(
  context: AppContext,
  {
    dbFile,
    sync,
    took,
  }: {
    dbFile: string;
    sync: Pick<SyncEngine, 'read'>;
    /** A read's time in the worker (the load log). */
    took: (query: string, ms: number) => void;
  },
) {
  const { stores, errors } = context;
  const contextNow = (): ReadContext => ({
    keepFor: keepWindow(stores.get('app.preferences')),
  });

  // Only the app's own pages get a port, as only they may `data:read`.
  const connect = (contents: WebContents) => {
    if (contents.isDestroyed() || !isAppUrl(contents.getURL())) return;
    // Not running: the page stops waiting and reads from main.
    if (!worker.running()) {
      contents.send(READ_PORT_LOST_CHANNEL);
      return;
    }
    const { port1, port2 } = new MessageChannelMain();
    worker.connect(contents.id, port1);
    contents.postMessage(READ_PORT_CHANNEL, null, [port2]);
  };
  const everyWindow = () => webContents.getAllWebContents().forEach(connect);

  const worker = createReadWorker({
    fork: () =>
      utilityProcess.fork(path.join(__dirname, 'read-worker.cjs'), [], {
        serviceName: 'Relay Data',
      }) as unknown as ReadProcess,
    file: dbFile,
    context: contextNow(),
    onMessage: (message) => {
      if (message.type === 'read') void sync.read(message.topic);
      else if (message.type === 'failed')
        errors.record({
          source: 'data',
          command: message.query,
          message: message.message,
          ref: errorRefs.query(message.query),
        });
      else {
        took(message.query, message.ms);
        errors.recovered(errorRefs.query(message.query));
      }
    },
    onReady: everyWindow,
    onLost: (code, gaveUp) => {
      for (const contents of webContents.getAllWebContents()) {
        if (!contents.isDestroyed()) contents.send(READ_PORT_LOST_CHANNEL);
      }
      errors.record({
        source: 'sync',
        command: 'read worker',
        message: gaveUp
          ? `Relay’s data process kept stopping (exit ${code}); the app reads from its main process instead.`
          : `Relay’s data process stopped (exit ${code}); it starts again.`,
        details: { crashed: true },
        ref: errorRefs.readWorker,
      });
    },
  });

  // Each page asks as its preload starts (a window reloaded on a switch
  // too), before its first reads, so none of them runs on main's thread.
  const ask = (event: Electron.IpcMainEvent) => {
    if (ipcSender(event)) connect(event.sender);
  };
  ipcMain.on(READ_PORT_ASK_CHANNEL, ask);
  context.scope.add(() => void ipcMain.off(READ_PORT_ASK_CHANNEL, ask));
  stores.subscribe((id) => {
    if (id === 'app.preferences') worker.setContext(contextNow());
  });
  context.scope.on(app, 'will-quit', () => worker.stop());
  // The worker holds the account's database open.
  context.scope.add(() => worker.stop());
  // Before the database goes (Remove all data): it holds the file open.
  context.commands.handle('reads.stop', () => worker.stop());
  worker.start();
  return worker;
}
