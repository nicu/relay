import { splitPluginCommandId } from '../../shared/plugins/manifest';
import { usePluginViewPage } from '../hooks/usePluginViewPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useStore } from '../hooks/useStore';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { PluginViewBarPresenter } from '../presenters/PluginViewBarPresenter';
import { Loader } from '../primitives';
import { KeyHintsContainer } from './KeyHintsContainer';
import { PluginViewListContainer } from './PluginViewListContainer';
import { SettingsSelectContainer } from './SettingsSelectContainer';

/**
 * A plugin's view (`plugin:<plugin>.<view>`, docs/plugins.md › Views): its
 * header, its search and filter, its rows as My work's list with the
 * list's keys and key strip; the right panel shows the selected row.
 */
export function PluginViewPageContainer({ view }: { view: string }) {
  const plugins = useStore('plugins.list');
  const named = splitPluginCommandId(view);
  const plugin = plugins.find((info) => info.manifest.id === named?.plugin);
  const spec = plugin?.manifest.views.find((v) => v.name === named?.name);
  const page = usePluginViewPage(view);
  const { read } = page;
  const phase = useLoaderVisible(read.status === 'loading');

  const title = spec?.title ?? 'Plugin view';
  const header = (
    <IssuesViewHeaderPresenter
      title={title}
      count={read.data ? page.total : undefined}
      status={plugin ? plugin.manifest.name : undefined}
    />
  );

  let body;
  if (!plugin || plugin.access === 'off') {
    body = (
      <MessagePresenter
        title={`${plugin?.manifest.name ?? 'This plugin'} is off`}
        detail="Turn it on in Settings › Plugins."
        tone="quiet"
      />
    );
  } else if (phase !== 'content') {
    body = phase === 'loader' && (
      <Loader size="page" label={`Loading ${title}`} />
    );
  } else if (read.status === 'error' && !read.data) {
    body = (
      <MessagePresenter
        title={`Couldn’t read ${title}`}
        detail={read.error}
        tone="error"
      />
    );
  } else if (page.total === 0) {
    body = (
      <MessagePresenter
        title={read.data?.empty ?? 'Nothing here'}
        tone="quiet"
      />
    );
  } else if (page.shownCount === 0) {
    body = (
      <MessagePresenter
        title="Nothing matches"
        detail="Change the search, or clear it."
        tone="quiet"
      />
    );
  } else {
    body = (
      <KeyedListLayout
        list={
          <PluginViewListContainer
            roots={page.tree}
            selection={page.selection}
            onSelectionChange={page.onSelectionChange}
            collapsed={page.collapsed}
            onCollapsedChange={page.setCollapsed}
            onActivate={page.onActivate}
            onRowMenu={page.onRowMenu}
            onKeyDown={page.onKeyDown}
          />
        }
        keys={<KeyHintsContainer hints={page.hints} />}
        onListMouseDown={page.onRegionMouseDown}
      />
    );
  }

  const filter = page.filter;
  const toolbar = read.data && page.total > 0 && (
    <PluginViewBarPresenter
      placeholder={read.data.search}
      search={page.search}
      onSearch={page.setSearch}
      count={
        page.shownCount === page.total
          ? String(page.total)
          : `${page.shownCount} of ${page.total}`
      }
      filter={
        filter && (
          <SettingsSelectContainer<string>
            label={filter.label}
            options={filter.options}
            value={filter.value}
            onSelect={page.setFilter}
          />
        )
      }
    />
  );

  return <IssuesViewLayout header={header} toolbar={toolbar} body={body} />;
}
