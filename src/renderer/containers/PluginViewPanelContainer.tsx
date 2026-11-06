import { useMemo } from 'react';
import { splitPluginCommandId } from '../../shared/plugins/manifest';
import { usePluginView } from '../data/usePluginView';
import { runCommand } from '../hooks/useCommands';
import { useIssueCursor } from '../hooks/useIssueCursor';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { usePluginViewFilter } from '../hooks/usePluginViewFilter';
import { useStore } from '../hooks/useStore';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { PluginDetailPresenter } from '../presenters/PluginDetailPresenter';
import { Icon } from '../primitives';
import {
  pluginViewCursor,
  pluginViewRows,
  pluginViewTree,
} from '../view-models/pluginView';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * A plugin view's right panel: the selected row's detail (the plugin's
 * Markdown and key/value pairs) and, for an issue row, that issue as My
 * work's panel shows it, under the panel's switch; the issue first when the
 * row has no detail.
 */
export function PluginViewPanelContainer({ view }: { view: string }) {
  const plugins = useStore('plugins.list');
  const named = splitPluginCommandId(view);
  const spec = plugins
    .find((info) => info.manifest.id === named?.plugin)
    ?.manifest.views.find((v) => v.name === named?.name);
  const [filter] = usePluginViewFilter(view);
  const read = usePluginView(view, filter);
  const [cursor] = useIssueCursor();
  const linkFor = useIssueLinks();
  const now = useNow();
  const rows = useMemo(
    () =>
      read.data
        ? pluginViewRows(pluginViewTree(view, read.data, now))
        : new Map(),
    [view, read.data, now],
  );
  const key = cursor.view === pluginViewCursor(view) ? cursor.key : null;
  const item = key ? rows.get(key) : undefined;
  const detail = item?.row.detail;
  const selected = item?.kind === 'issue' ? item.key : null;

  const page = {
    label: spec?.title ?? 'Details',
    lead: spec && <Icon name={`lucide:${spec.icon}`} size="sm" />,
    padded: true,
    body: detail ? (
      <PluginDetailPresenter
        title={item.row.title}
        markdown={detail.markdown}
        fields={detail.fields}
        linkFor={linkFor}
        onOpenUrl={(url) => void runCommand('app.openExternal', { url })}
      />
    ) : (
      <MessagePresenter
        title={item ? 'No details' : 'Nothing selected'}
        detail={item ? undefined : 'Select a row to see it here.'}
        tone="quiet"
      />
    ),
  };
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, selected)}
      preferred={detail || !selected ? 'page' : 'issue'}
      reset={key}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={selected}
        />
      )}
    />
  );
}
