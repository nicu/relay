import { useEffect, type RefObject } from 'react';
import { runCommand } from './useCommands';
import { isEditable } from './useKeymap';

/** An email file, by name or type. */
const isEml = (file: File) =>
  /\.eml$/i.test(file.name) || file.type === 'message/rfc822';

/** Most bytes of an .eml read: past this, it's attachments. */
const EML_MAX = 20 * 1024 * 1024;

const toast = (error: unknown) =>
  void runCommand('app.toast', {
    message: error instanceof Error ? error.message : String(error),
  });

/** Kept as a capture, then shown (docs/plans/capture.md). */
async function capture(params: { text?: string; eml?: string }) {
  const made = await runCommand('capture.create', params);
  if (made) void runCommand('capture.show', { id: made.id });
}

/**
 * Inbox takes captures (docs/plans/capture.md): ⌘V with no text field
 * focused captures the clipboard (main reads it: its HTML never comes
 * here), and text or an .eml file dropped on the page is captured.
 */
export function useCaptureDrop(view: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = view.current;
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isEditable(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      void runCommand('capture.fromClipboard', undefined).catch(toast);
    };
    const accepts = (event: DragEvent) => {
      const types = event.dataTransfer?.types ?? [];
      return types.includes('Files') || types.includes('text/plain');
    };
    const onDragOver = (event: DragEvent) => {
      if (isEditable(event.target) || !accepts(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDrop = (event: DragEvent) => {
      if (isEditable(event.target) || !accepts(event)) return;
      const data = event.dataTransfer;
      if (!data) return;
      event.preventDefault();
      const emails = [...data.files].filter(isEml);
      if (emails.length > 0) {
        for (const file of emails) {
          if (file.size > EML_MAX) {
            toast(new Error(`${file.name} is too large to capture.`));
            continue;
          }
          void file
            .text()
            .then((eml) => capture({ eml }))
            .catch(toast);
        }
        return;
      }
      const text = data.getData('text/plain');
      if (text.trim()) void capture({ text }).catch(toast);
    };
    document.addEventListener('paste', onPaste);
    element?.addEventListener('dragover', onDragOver);
    element?.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('paste', onPaste);
      element?.removeEventListener('dragover', onDragOver);
      element?.removeEventListener('drop', onDrop);
    };
  }, [view]);
}
