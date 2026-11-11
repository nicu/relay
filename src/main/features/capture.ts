// Capture (docs/plans/capture.md): a fragment of an email or a Teams / Slack
// conversation the user selected in any app, sent to Relay. No mailbox or
// chat sync and no tenant permissions: the user picks what comes in. The
// global shortcut (preference `captureShortcut`, held through
// `context.outbound` like the spotlight's) and ⌘K's Capture Clipboard read
// the clipboard here, in main: its text, else its HTML read to text, so no
// HTML ever reaches a window. The capture opens in the main window's Inbox.

import { app, clipboard } from 'electron';
import { createKnowledgeRepository } from '../db/knowledge';
import { createCaptureRepository } from '../db/captures';
import { registerCaptureCommands } from '../capture/commands';
import type { AppContext } from '../core/context';
import type { Write } from '../data/mutations';
import type { Topic } from '../../shared/data/topics';
import { ready } from './spotlight';

/** What the clipboard holds, as text and HTML ('' when it holds none). */
export interface CaptureClipboard {
  read(): Promise<{ text: string; html: string }>;
}

/** One of the clipboard's types as text, '' when it has none. */
async function readType(type: string): Promise<string> {
  for (const item of await clipboard.read()) {
    if (!item.types.includes(type)) continue;
    const value = await item.getType(type);
    return value instanceof Blob ? value.text() : '';
  }
  return '';
}

export const systemClipboard: CaptureClipboard = {
  read: async () => {
    const [text, html] = await Promise.all([
      clipboard.readText(),
      readType('text/html').catch(() => ''),
    ]);
    return { text, html };
  },
};

/**
 * Demo mode's clipboard (RELAY_DEMO): always this conversation, so the
 * shortcut and ⌘K show what they do without reading the computer's.
 */
export const DEMO_CLIPBOARD_TEXT = `[09:41] Priya Shah: The supplier invoice totals are still off by a cent on NW-127 for the Lisbon warehouse.
[09:43] Marco Silva: Only when the price list has three decimals? We saw that in staging too.
[09:44] Priya Shah: Yes, and the export to finance rounds again. Can we get this fixed before the month-end run?`;

export const demoClipboard: CaptureClipboard = {
  read: async () => ({ text: DEMO_CLIPBOARD_TEXT, html: '' }),
};

export function registerCapture(
  context: AppContext,
  deps: {
    write: Write;
    changed: (topics: Topic[]) => void;
    clipboard: CaptureClipboard;
  },
) {
  const { commands, stores, windows, outbound, db } = context;
  const captures = createCaptureRepository(db);
  const { create } = registerCaptureCommands({
    commands,
    stores,
    captures,
    knowledge: createKnowledgeRepository(db),
    write: deps.write,
    changed: deps.changed,
    errors: context.errors,
  });

  /** The capture in the main window's Inbox, brought forward. */
  const show = async (id: string) => {
    const existed = !!windows.get('main');
    const main = windows.open('main');
    if (process.platform === 'darwin') app.focus({ steal: true });
    if (!existed) await ready(main);
    void commands.run('capture.show', { id }, main);
  };

  // The user's own action wherever it came from (the shortcut has no
  // window): an undo step.
  commands.handle('capture.fromClipboard', async () => {
    const { text, html } = await deps.clipboard.read();
    const made = create({ text, ...(html ? { html } : {}) }, true);
    if (!made) {
      void commands.run('app.toast', {
        message:
          'Nothing to capture: copy some text from an email or a chat first.',
      });
      return null;
    }
    await show(made.id);
    return made;
  });

  // The shortcut, kept in step with the preference, as the spotlight's.
  let held: string | null = null;
  const apply = () => {
    const wanted = stores.get('app.preferences').captureShortcut;
    const next = wanted === 'off' ? null : wanted;
    if (next === held) return;
    if (held) outbound.unregisterShortcut(held);
    held = null;
    if (!next) return;
    if (
      outbound.registerShortcut(
        next,
        () =>
          void commands
            .run('capture.fromClipboard', undefined, null)
            .catch((error: unknown) =>
              context.errors.record({
                source: 'capture',
                command: 'capture.fromClipboard',
                message: error instanceof Error ? error.message : String(error),
              }),
            ),
      )
    ) {
      held = next;
    } else {
      void commands.run('app.toast', {
        message: `${next.replace('CommandOrControl', 'Cmd').replace('Alt', 'Option')} is taken by another app. Pick another in Settings › General › Capture from anywhere.`,
      });
    }
  };
  apply();
  stores.subscribe((id) => {
    if (id === 'app.preferences') apply();
  });
}
