import type { WindowFrameInfo } from '../../shared/window-frame';

/** Frame info is fixed for the lifetime of the window. */
export function usePlatform(): WindowFrameInfo & { modifierLabel: string } {
  const frame = window.jiraAssistant.frame;
  return {
    ...frame,
    modifierLabel: frame.platform === 'macos' ? '⌘' : 'Ctrl ',
  };
}
