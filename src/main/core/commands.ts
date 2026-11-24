import { BrowserWindow } from 'electron';
import type { Scope } from '../account/scope';
import { BUS_IPC } from '../../shared/bridge';
import {
  COMMANDS,
  type CommandId,
  type CommandParams,
  type CommandResult,
} from '../../shared/commands';

export interface CommandContext {
  /** The window the trigger came from (or the focused one), if any. */
  window: BrowserWindow | null;
}

type Handler<K extends CommandId> = (
  params: CommandParams<K>,
  context: CommandContext,
) => CommandResult<K> | Promise<CommandResult<K>>;

/**
 * Runs commands by id. Feature modules register handlers for the main-hosted
 * commands they own; anything in main (menus, tray, MCP, other features) runs
 * them through here. Window-hosted commands are forwarded to a renderer.
 */
export class CommandBus {
  // Keyed by id; the handle()/run() signatures keep each entry's types paired.
  private handlers = new Map<CommandId, unknown>();

  handle<K extends CommandId>(id: K, handler: Handler<K>) {
    if (COMMANDS[id].host !== 'main') {
      throw new Error(`${id} is window-hosted; register it in the renderer.`);
    }
    if (this.handlers.has(id)) throw new Error(`${id} already has a handler.`);
    this.handlers.set(id, handler);
  }

  /**
   * The same bus, whose handlers registered through it go when `scope`
   * closes: an account's features, made again for the next one opened.
   */
  scoped(scope: Scope): CommandBus {
    const handle: CommandBus['handle'] = (id, handler) => {
      this.handle(id, handler);
      scope.add(() => {
        if (this.handlers.get(id) === handler) this.handlers.delete(id);
      });
    };
    // Work of a closed account finishing late runs nothing in the next one.
    const run: CommandBus['run'] = async (id, params, from) =>
      scope.closed ? undefined : this.run(id, params, from);
    return Object.assign(Object.create(this) as CommandBus, { handle, run });
  }

  async run<K extends CommandId>(
    id: K,
    params: CommandParams<K>,
    /**
     * Where it came from: the window the user acted in (an undo step, and
     * where a window command goes), or null for automation (MCP, rules, a
     * timer); a window command from null goes to the focused window.
     */
    from: BrowserWindow | null,
  ): Promise<CommandResult<K> | undefined> {
    if (COMMANDS[id].host === 'window') {
      const target = from ?? BrowserWindow.getFocusedWindow();
      if (target) target.webContents.send(BUS_IPC.dispatch, id, params);
      else console.warn(`${id} needs a window, and none is open.`);
      return undefined;
    }
    const handler = this.handlers.get(id) as Handler<K> | undefined;
    if (!handler) throw new Error(`No handler registered for ${id}.`);
    return handler(params, { window: from });
  }
}
