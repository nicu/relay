import {
  pluginActions,
  PLUGIN_TONES,
  type PluginBadgeView,
} from '../view-models/plugins';
import { usePluginBadges } from '../data/usePluginResults';
import { useStore } from './useStore';

/**
 * The badges plugins that are on put on issue rows (`list.rowBadge`), by
 * key: asked for as rows are drawn, so only the rows shown are read, in one
 * call per plugin (docs/plugins.md › Slots).
 */
export function usePluginRowBadges(): (key: string) => PluginBadgeView[] {
  const plugins = useStore('plugins.list');
  const badgesOf = usePluginBadges(
    pluginActions(plugins, 'list.rowBadge'),
    plugins,
  );
  return (key) =>
    badgesOf(key).map(({ action, badge }) => ({
      command: action.command,
      text: badge.text,
      tone: PLUGIN_TONES[badge.tone],
    }));
}
