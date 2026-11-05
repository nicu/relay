import { useEffect } from 'react';
import { isEqual } from '../../shared/equal';
import type {
  PluginSlotContexts,
  PluginSlotId,
} from '../../shared/plugins/slots';
import {
  pluginActions,
  type PluginActionView,
  type ShownSlots,
} from '../view-models/plugins';
import { createLocalStore, useLocalStore } from './localStore';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

/** The slots shown in this window now, with their context (⌘K's plugin rows). */
export const shownSlots = createLocalStore<ShownSlots>({});

/** The slots shown now, re-rendering when one comes or goes. */
export const useShownSlots = () => useLocalStore(shownSlots);

/**
 * What plugins add to a slot this view shows (docs/plugins.md › Slots), and
 * running one with the slot's context. While mounted, the slot and its
 * context are in `shownSlots`, so ⌘K offers its commands too.
 */
export function usePluginSlot<S extends PluginSlotId>(
  slot: S,
  context: PluginSlotContexts[S],
): { actions: PluginActionView[]; run: (command: string) => void } {
  const plugins = useStore('plugins.list');

  useEffect(() => {
    const shown = shownSlots.get();
    if (!isEqual(shown[slot], context))
      shownSlots.set({ ...shown, [slot]: context });
  });
  useEffect(
    () => () => {
      const { [slot]: _gone, ...rest } = shownSlots.get();
      shownSlots.set(rest);
    },
    [slot],
  );

  return {
    actions: pluginActions(plugins, slot),
    // A failure toasts from main; nothing to do here.
    run: (command) =>
      void runCommand('plugins.run', { command, context }).catch(() => {}),
  };
}
