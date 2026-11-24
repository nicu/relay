import { COMMANDS } from '../../shared/commands';
import { fetchProgress } from '../view-models/fetchEverything';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * View › Sync on every view of issues: Refresh (`view.refresh`) and Fetch
 * Everything (`issues.fetchEverything`, its progress while it runs); and
 * the header's quiet line: Fetch Everything's progress or error, else the
 * view's own (`status`).
 */
export function useSyncMenu(status?: string) {
  const { acceleratorFor } = usePlatform();
  const fetchAll = useStore('issues.fetchEverything');
  const progress = fetchProgress(fetchAll);
  const entries = (): MenuEntry[] => [
    {
      label: 'Sync',
      submenu: () => [
        {
          label: COMMANDS['view.refresh'].title,
          accelerator: acceleratorFor('view.refresh'),
          run: () => void runCommand('view.refresh', undefined),
        },
        {
          label: fetchAll.running
            ? `Fetching Everything… ${progress}`
            : COMMANDS['issues.fetchEverything'].title,
          enabled: !fetchAll.running,
          run: () => void runCommand('issues.fetchEverything', undefined),
        },
      ],
      run: () => {},
    },
  ];
  return {
    entries,
    status: fetchAll.running
      ? `Fetching everything · ${progress.toLowerCase()}`
      : (fetchAll.error ?? status),
  };
}
