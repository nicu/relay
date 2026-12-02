import { useEffect } from 'react';
import { isEqual } from '../../shared/equal';
import type { PluginSlotContexts } from '../../shared/plugins/slots';
import { statusActions, type StatusAction } from '../view-models/plugins';
import { shownSlots } from './usePluginSlot';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

/**
 * What plugins add beside an issue's status (slot `issue.status`,
 * docs/plugins.md › Slots), wherever the status shows. `palette`: this is
 * the issue ⌘K acts on (the issue panel's), so its plugin commands are
 * offered there with this issue; other places draw the buttons only.
 */
export function useStatusActions(
  issue: { key: string; status: { id: string; name: string } } | undefined,
  { palette = false }: { palette?: boolean } = {},
): StatusAction[] {
  const plugins = useStore('plugins.list');
  const context: PluginSlotContexts['issue.status'] | null = issue
    ? { key: issue.key, statusId: issue.status.id, status: issue.status.name }
    : null;

  useEffect(() => {
    if (!palette) return;
    const shown = shownSlots.get();
    if (!context) {
      if (shown['issue.status']) {
        const { 'issue.status': _gone, ...rest } = shown;
        shownSlots.set(rest);
      }
      return;
    }
    if (!isEqual(shown['issue.status'], context))
      shownSlots.set({ ...shown, 'issue.status': context });
  });
  useEffect(
    () => () => {
      if (!palette) return;
      const { 'issue.status': _gone, ...rest } = shownSlots.get();
      shownSlots.set(rest);
    },
    [palette],
  );

  if (!context) return [];
  return statusActions(plugins, {
    key: context.key,
    status: context.status,
  }).map((action) => ({
    ...action,
    // A failure toasts from main; nothing to do here.
    onRun: () =>
      void runCommand('plugins.run', {
        command: action.command,
        context,
      }).catch(() => {}),
  }));
}
