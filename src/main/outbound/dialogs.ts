// The system's own dialogs, in one place (docs/security.md): a message box
// main draws (a page can't draw or click it), and the pickers for a file to
// open or save or a folder. Each is the window's sheet when there is one
// (the command's `from.window`), else free-standing. Electron's `dialog` is
// read at each call, so end-to-end tests can stand in for it.

import {
  dialog,
  type BrowserWindow,
  type MessageBoxOptions,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from 'electron';

type Parent = BrowserWindow | null | undefined;

/** The button picked (its index). */
export async function messageBox(options: MessageBoxOptions, from: Parent) {
  const { response } = from
    ? await dialog.showMessageBox(from, options)
    : await dialog.showMessageBox(options);
  return response;
}

/** Whether the user picked the first button (`confirm` in `buttons[0]`). */
export const confirmed = async (options: MessageBoxOptions, from: Parent) =>
  (await messageBox(options, from)) === 0;

/** The paths picked to open; empty when cancelled. */
export async function pickToOpen(options: OpenDialogOptions, from: Parent) {
  const { canceled, filePaths } = from
    ? await dialog.showOpenDialog(from, options)
    : await dialog.showOpenDialog(options);
  return canceled ? [] : filePaths;
}

/** Where to save; null when cancelled. */
export async function pickToSave(options: SaveDialogOptions, from: Parent) {
  const { canceled, filePath } = from
    ? await dialog.showSaveDialog(from, options)
    : await dialog.showSaveDialog(options);
  return canceled || !filePath ? null : filePath;
}
