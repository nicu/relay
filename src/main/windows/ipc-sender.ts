// Who sent an IPC message, checked the same way on every channel
// (docs/security.md › Windows): only a frame showing one of the app's own
// pages is heard, and a page an account switch left behind (left-behind.ts)
// is told apart, so a channel answers it empty instead of acting on the
// next account.

import { BrowserWindow } from 'electron';
import { isAppUrl } from './app-url';
import { isLeftBehind } from './left-behind';

type IpcEvent = Electron.IpcMainEvent | Electron.IpcMainInvokeEvent;

/** An app page that sent a message: its window, and whether a switch left it behind. */
export interface IpcSender {
  window: BrowserWindow | null;
  leftBehind: boolean;
}

/** The sender, or null for anything that isn't the app's own page. */
export function ipcSender(event: IpcEvent): IpcSender | null {
  if (!isAppUrl(event.senderFrame?.url)) return null;
  return {
    window: BrowserWindow.fromWebContents(event.sender),
    leftBehind: isLeftBehind(event.sender),
  };
}

/** The sender; throws for anything that isn't the app's own page. */
export function appSender(event: IpcEvent): IpcSender {
  const sender = ipcSender(event);
  if (!sender) throw new Error('IPC from an unknown sender was rejected.');
  return sender;
}
