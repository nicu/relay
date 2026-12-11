// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const handlers = new Map<string, (...args: unknown[]) => unknown>();
const showMessageBox = vi.fn();

vi.mock('electron', () => ({
  BrowserWindow: {},
  ipcMain: {
    handle: (channel: string, run: (...args: unknown[]) => unknown) =>
      void handlers.set(channel, run),
    on: () => {},
  },
  dialog: { showMessageBox: (...args: unknown[]) => showMessageBox(...args) },
}));
vi.mock('../../windows/ipc-sender', () => ({
  appSender: () => ({ window: null, leftBehind: false }),
  ipcSender: () => ({ window: null, leftBehind: false }),
}));

const { registerBusIpc } = await import('../bus-ipc');
const { BUS_IPC } = await import('../../../shared/bridge');

const run = vi.fn();

beforeEach(() => {
  handlers.clear();
  run.mockReset();
  showMessageBox.mockReset();
  registerBusIpc({ run } as never, { get: () => undefined } as never, {
    record: vi.fn(),
  });
});

const fromWindow = (id: string) =>
  handlers.get(BUS_IPC.run)!({}, id, { id: 'client-1' });

describe('a window handing a client token to the clipboard', () => {
  it.each(['mcp.copyConfig', 'mcp.revealToken', 'mcp.regenerateToken'])(
    '%s asks in a dialog main draws; Cancel copies nothing',
    async (id) => {
      showMessageBox.mockResolvedValue({ response: 1 });
      await fromWindow(id);
      expect(showMessageBox).toHaveBeenCalledOnce();
      expect(run).not.toHaveBeenCalled();

      showMessageBox.mockResolvedValue({ response: 0 });
      await fromWindow(id);
      expect(run).toHaveBeenCalledWith(id, { id: 'client-1' }, null);
    },
  );
});
