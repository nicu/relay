import { contextBridge, ipcRenderer } from 'electron';
import { BUS_IPC, type AppBridge } from './shared/bridge';
import type { CommandId } from './shared/commands';
import { createPortReads, type ReadPort } from './shared/data/port-reads';
import {
  READ_PORT_ASK_CHANNEL,
  READ_PORT_CHANNEL,
  READ_PORT_LOST_CHANNEL,
} from './shared/data/read-worker';
import { DATA_IPC } from './shared/data/sync';
import type { Source } from './shared/data/tables';
import type { StoreId } from './shared/stores';
import {
  IPC,
  type WindowFrameInfo,
  type WindowState,
} from './shared/window-frame';

function subscribe<A extends unknown[]>(
  channel: string,
  listener: (...args: A) => void,
) {
  const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) =>
    listener(...(args as A));
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

// Reads on the data process's port (shared/data/port-reads.ts).
const read = createPortReads({
  viaMain: (query, params, options) =>
    ipcRenderer.invoke(DATA_IPC.read, query, params, options),
  onPort: (listener) =>
    ipcRenderer.on(READ_PORT_CHANNEL, (event) =>
      // A DOM MessagePort: its answers arrive as MessageEvents of PortAnswer.
      listener(event.ports[0] as unknown as ReadPort | undefined),
    ),
  onLost: (listener) => ipcRenderer.on(READ_PORT_LOST_CHANNEL, listener),
  askPort: () => ipcRenderer.send(READ_PORT_ASK_CHANNEL),
});

// Read synchronously so the first render already has the right frame.
const frame = ipcRenderer.sendSync(IPC.frameInfo) as WindowFrameInfo;

const bridge: AppBridge = {
  frame,
  window: {
    getState: () => ipcRenderer.invoke(IPC.getState),
    onState: (listener) => subscribe<[WindowState]>(IPC.state, listener),
    minimize: () => ipcRenderer.send(IPC.minimize),
    toggleMaximize: () => ipcRenderer.send(IPC.toggleMaximize),
    showMenu: (x, y) => ipcRenderer.send(IPC.showMenu, x, y),
    setChrome: (colors) => ipcRenderer.send(IPC.setChrome, colors),
  },
  commands: {
    run: (id, params) => ipcRenderer.invoke(BUS_IPC.run, id, params),
    onDispatch: (listener) =>
      subscribe<[CommandId, unknown]>(BUS_IPC.dispatch, listener),
  },
  stores: {
    get: (id) => ipcRenderer.sendSync(BUS_IPC.storeGet, id),
    onChange: (listener) =>
      subscribe<[StoreId, unknown]>(BUS_IPC.storeChanged, listener),
  },
  data: {
    // The worker's answer, as the query's result: what it reads is typed by
    // name on both sides, not through the port.
    read: (query, params, options) => read(query, params, options) as never,
    mutate: (mutation, params, options) =>
      ipcRenderer.invoke(DATA_IPC.mutate, mutation, params, options),
    onChanged: (listener) => subscribe<[Source[]]>(DATA_IPC.changed, listener),
  },
};

contextBridge.exposeInMainWorld('relay', bridge);
