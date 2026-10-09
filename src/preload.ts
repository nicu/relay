import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  IPC,
  type AppCommand,
  type AppBridge,
  type WindowFrameInfo,
  type WindowState,
} from './shared/window-frame';

function subscribe<T>(channel: string, listener: (value: T) => void) {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

// Read synchronously so the first render already has the right frame.
const frame = ipcRenderer.sendSync(IPC.frameInfo) as WindowFrameInfo;

const bridge: AppBridge = {
  frame,
  window: {
    getState: () => ipcRenderer.invoke(IPC.getState),
    onState: (listener) => subscribe<WindowState>(IPC.state, listener),
    minimize: () => ipcRenderer.send(IPC.minimize),
    toggleMaximize: () => ipcRenderer.send(IPC.toggleMaximize),
    close: () => ipcRenderer.send(IPC.close),
    showMenu: (x, y) => ipcRenderer.send(IPC.showMenu, x, y),
    setChrome: (colors) => ipcRenderer.send(IPC.setChrome, colors),
  },
  onCommand: (listener) => subscribe<AppCommand>(IPC.command, listener),
};

contextBridge.exposeInMainWorld('jiraAssistant', bridge);
