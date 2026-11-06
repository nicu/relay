import type { PluginSlotContexts } from '../../shared/plugins/slots';
import { usePluginSections } from '../data/usePluginResults';
import { runCommand } from '../hooks/useCommands';
import { usePluginSlot } from '../hooks/usePluginSlot';
import { useStore } from '../hooks/useStore';
import {
  PluginSectionPresenter,
  PluginSectionRowPresenter,
} from '../presenters/PluginSectionPresenter';
import {
  pluginSectionView,
  type PluginSectionRowView,
} from '../view-models/plugins';
import { RailListContainer } from './RailListContainer';

/**
 * The sections plugins add to a slot that draws them (`issue.rail`,
 * `today.section`): each its contribution's title, its fields, and its rows
 * as a rail list; a row with an issue opens it.
 */
export function PluginSectionsContainer<
  S extends 'issue.rail' | 'today.section',
>({ slot, context }: { slot: S; context: PluginSlotContexts[S] }) {
  const plugins = useStore('plugins.list');
  const { actions } = usePluginSlot(slot, context);
  const sections = usePluginSections(slot, context, actions, plugins);
  return (
    <>
      {sections.map(({ action, section, status, error }) => {
        const view = pluginSectionView(section, status, error);
        return (
          <PluginSectionPresenter
            key={action.command}
            command={action.command}
            title={action.title}
            fields={view.fields}
            hint={view.hint}
            list={
              view.rows.length > 0 && (
                <RailListContainer<PluginSectionRowView>
                  items={view.rows}
                  getKey={(row) => row.id}
                  getLabel={(row) => row.title}
                  label={action.title}
                  renderItem={(row, state) => (
                    <PluginSectionRowPresenter
                      row={row}
                      focused={state.focused}
                    />
                  )}
                  onOpen={(row) => {
                    if (row.issueKey)
                      void runCommand('issue.open', { key: row.issueKey });
                  }}
                />
              )
            }
          />
        );
      })}
    </>
  );
}
