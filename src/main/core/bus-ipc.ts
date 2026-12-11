import { BrowserWindow, ipcMain } from 'electron';
import { confirmed as answeredYes } from '../outbound/dialogs';
import { BUS_IPC } from '../../shared/bridge';
import {
  COMMANDS,
  isCommandId,
  paramsOfCommand,
  type CommandId,
} from '../../shared/commands';
import { errorMessage } from '../../shared/errors';
import type { ErrorRecorder } from '../errors/log';
import type { StoreId } from '../../shared/stores';
import { appSender, ipcSender } from '../windows/ipc-sender';
import type { CommandBus } from './commands';
import { askFromWindow, refusedFromWindow, type WindowAsk } from './ipc-params';
import type { StoreHub } from './stores';

/**
 * The user's answer, in a dialog main draws (a page can't draw or click it),
 * so a window alone never widens access or redirects a credential.
 */
const confirmed = (ask: WindowAsk, window: BrowserWindow | null) =>
  answeredYes(
    {
      type: 'warning',
      buttons: [ask.confirm, 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: ask.message,
      detail: ask.detail,
    },
    window,
  );

/** What hands a client's token to the clipboard asks first: a window alone never takes it. */
export const TOKEN_ASKS: Partial<Record<CommandId, WindowAsk>> = {
  'mcp.copyConfig': {
    message: 'Copy this MCP client’s config?',
    detail:
      'It holds the client’s token: any app that reads the clipboard in the next minute can reach your issues through Relay.',
    confirm: 'Copy',
  },
  'mcp.revealToken': {
    message: 'Copy this MCP client’s token?',
    detail:
      'Any app that reads the clipboard in the next minute can reach your issues through Relay with it.',
    confirm: 'Copy',
  },
  'mcp.regenerateToken': {
    message: 'Regenerate this MCP client’s token?',
    detail:
      'The old token stops working, and the new config is copied: any app that reads the clipboard in the next minute can reach your issues through Relay.',
    confirm: 'Regenerate',
  },
};

/**
 * Lets renderers run main-hosted commands and read stores. Params a
 * command's schema refuses are recorded (`errors`, the shown account's) and
 * thrown back to the window: no handler sees them.
 */
export function registerBusIpc(
  commands: CommandBus,
  stores: StoreHub,
  errors: Pick<ErrorRecorder, 'record'>,
) {
  const checked = <K extends CommandId>(id: K, params: unknown) => {
    try {
      return paramsOfCommand(id, params);
    } catch (error) {
      errors.record({
        source: 'data',
        command: id,
        message: errorMessage(error),
      });
      throw error;
    }
  };

  ipcMain.handle(BUS_IPC.run, async (event, id: unknown, params: unknown) => {
    const from = appSender(event);
    if (!isCommandId(id)) throw new Error(`Unknown command: ${String(id)}`);
    // A window's own command goes back to it, as the app's menu hands one
    // (`CommandBus.run`): automation and the window run it the same way.
    if (COMMANDS[id].host === 'window') {
      if (!from.leftBehind && from.window)
        return commands.run(id, checked(id, params), from.window);
      return undefined;
    }
    // A page an account switch left behind acts on the next account: dropped.
    if (from.leftBehind) return undefined;
    const refused = refusedFromWindow(id, params);
    if (refused) throw new Error(refused);
    const { window } = from;
    // Widening asks the user first; Cancel leaves everything as it was.
    const ask =
      TOKEN_ASKS[id] ??
      askFromWindow(
        id,
        params,
        stores.get('app.preferences'),
        stores.get('plugins.list') ?? [],
      );
    if (ask && !(await confirmed(ask, window))) return undefined;
    return commands.run(id, checked(id, params), window);
  });

  ipcMain.on(BUS_IPC.storeGet, (event, id: unknown) => {
    // Left behind by an account switch: the next account's stores aren't
    // its to read; it reloads with its own.
    const from = ipcSender(event);
    if (!from || from.leftBehind || typeof id !== 'string') {
      event.returnValue = undefined;
      return;
    }
    event.returnValue = stores.get(id as StoreId);
  });
}
