// A plugin's process, its end of PLUGIN_CHANNEL (docs/plugins.md › Host):
// the plugin's code loaded into its sandbox (sandbox.ts), its commands run
// there, and every `relay` call asked of main. Apart from worker.ts, which
// takes the process's network away first, so the headless test app runs
// it in its own process (src/test/electron.ts).

import { processEnd, type ChannelPort } from '../core/channel';
import { PLUGIN_CHANNEL } from './protocol';
import { createPluginSandbox, type PluginSandbox } from './sandbox';
import { errorMessage } from '../../shared/errors';

export function servePlugin(port: ChannelPort) {
  let sandbox: PluginSandbox | null = null;
  let failedLoad: string | null = null;

  const channel = processEnd(
    PLUGIN_CHANNEL,
    port,
    {
      run: async ({ command, input }) => {
        if (!sandbox) throw new Error(failedLoad ?? 'The plugin isn’t loaded.');
        return (await sandbox.run(command, input)) ?? null;
      },
    },
    {
      load: ({ plugin, code }) => {
        try {
          sandbox = createPluginSandbox(plugin, code, {
            call(method, args, done) {
              channel
                .request('call', {
                  method,
                  args: JSON.parse(args) as unknown[],
                })
                .then(
                  (value) => done(true, JSON.stringify(value ?? null)),
                  (error: unknown) => done(false, errorMessage(error)),
                );
            },
            log: (level, text) => console[level](`[${plugin}] ${text}`),
          });
        } catch (error) {
          failedLoad = errorMessage(error);
        }
      },
    },
  );
  return channel;
}
