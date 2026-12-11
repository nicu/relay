import { commandEntry } from '../view-models/commandEntry';
import { fetchProgress } from '../view-models/fetchEverything';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * View › Sync on every view of issues: Refresh (`view.refresh`) and Fetch
 * Everything (`issues.fetchEverything`, its progress while it runs). The
 * progress itself is the sidebar's footer's (`SidebarStatusContainer`).
 */
export function useSyncMenu() {
  const { acceleratorFor } = usePlatform();
  const fetchAll = useStore('issues.fetchEverything');
  const progress = fetchProgress(fetchAll);
  const entries = (): MenuEntry[] => [
    {
      label: 'Sync',
      submenu: () => [
        commandEntry(
          'view.refresh',
          () => void runCommand('view.refresh', undefined),
          { accelerator: acceleratorFor('view.refresh') },
        ),
        commandEntry(
          'issues.fetchEverything',
          () => void runCommand('issues.fetchEverything', undefined),
          {
            ...(fetchAll.running
              ? { label: `Fetching everything · ${progress.toLowerCase()}` }
              : {}),
            enabled: !fetchAll.running,
          },
        ),
      ],
      run: () => {},
    },
  ];
  return { entries };
}
