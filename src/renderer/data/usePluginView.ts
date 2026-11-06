// A plugin's view (docs/plugins.md › Views): its rows, read through
// `plugins.view` and kept like any read. It depends on every issue list
// (`search`) and on each issue it names, so a change to any of them (a
// label an action added) reads it again; and on what the plugin was granted
// and set, so changing those does too.

import { useQuery } from '@tanstack/react-query';
import { topics, type Topic } from '../../shared/data/topics';
import type { PluginViewData } from '../../shared/plugins/views';
import { pluginViewKeys } from '../../shared/plugins/views';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { cleanIpcError } from '../lib/ipcError';
import { stampOf } from './usePluginResults';

/** The view's rows: `data` once read, and how reading went. */
export function usePluginView(view: string, filter: string | undefined) {
  const plugins = useStore('plugins.list');
  const query = useQuery({
    queryKey: [
      topics.search(),
      'plugin-view',
      view,
      filter ?? null,
      stampOf(plugins, view),
    ],
    queryFn: async () => {
      const data = await runCommand('plugins.view', {
        view,
        ...(filter === undefined ? {} : { filter }),
      });
      const dependsOn: Topic[] = [
        topics.list('assigned'),
        ...(data ? pluginViewKeys(data).map(topics.issue) : []),
      ];
      return { data, dependsOn };
    },
  });
  const error = query.error
    ? cleanIpcError(
        query.error instanceof Error
          ? query.error.message
          : String(query.error),
      )
    : undefined;
  return {
    data: query.data?.data as PluginViewData | undefined,
    status: query.isError ? 'error' : query.data ? 'ready' : 'loading',
    error,
    refetch: () => void query.refetch(),
  } as const;
}
