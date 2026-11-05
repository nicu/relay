import { CHAT_PLACES, type ChatPlaceView } from '../view-models/chatPlaces';
import { runCommand } from './useCommands';
import { useMenuButton } from './useContextMenu';

/**
 * The chat's ⋯ menu, the same in each place: Dock, Tab, Float, Page (the
 * current one checked), and Minimise while floating. Each runs its
 * command, unless `handle` moves there itself (the page's own Dock).
 */
export function useChatPlaceMenu(
  place: ChatPlaceView,
  handle?: Partial<Record<ChatPlaceView, () => void>>,
) {
  const menu = useMenuButton();
  const move = (to: ChatPlaceView) => {
    if (to === place) return;
    const own = handle?.[to];
    if (own) own();
    else if (to === 'dock') void runCommand('assistant.dock', undefined);
    else if (to === 'tab') void runCommand('assistant.showAsTab', undefined);
    else if (to === 'float') {
      void runCommand('assistant.toggleFloat', undefined);
    } else void runCommand('assistant.openInMain', undefined);
  };
  const show = () =>
    void menu.show(
      [
        ...CHAT_PLACES.map(({ value, label }) => ({
          label,
          checked: value === place,
          run: () => move(value),
        })),
        ...(place === 'float'
          ? [
              { separator: true } as const,
              {
                label: 'Minimise',
                run: () => void runCommand('assistant.minimise', undefined),
              },
            ]
          : []),
      ],
      { label: 'Where the chat shows' },
    );
  return { buttonRef: menu.buttonRef, open: menu.open, show };
}
