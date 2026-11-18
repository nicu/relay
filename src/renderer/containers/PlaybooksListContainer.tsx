import type { Playbook } from '../../shared/playbooks';
import { runCommand } from '../hooks/useCommands';
import { selectPlaybook } from '../hooks/usePlaybooksCursor';
import type { PlaybooksPage } from '../hooks/usePlaybooksPage';
import { useTokenPx } from '../hooks/useTokenPx';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { PlaybookRowPresenter } from '../presenters/PlaybookRowPresenter';
import { playbookRowView } from '../view-models/playbooksPage';
import { VirtualListContainer } from './VirtualListContainer';

/** The Playbooks page's list, as the Skills page's. */
export function PlaybooksListContainer({ page }: { page: PlaybooksPage }) {
  const { all, openId } = page;
  const rowHeight = useTokenPx('--rule-row-min-h');
  return (
    <VirtualListContainer<Playbook>
      handleRef={page.listRef}
      items={all}
      getKey={(playbook) => playbook.id}
      estimateSize={() => rowHeight}
      measure
      multiple={false}
      label="Playbooks"
      getLabel={(playbook) => playbook.name}
      selection={openId ? new Set([openId]) : new Set<string>()}
      onSelectionChange={(next) => {
        const id = [...next][0];
        if (id) selectPlaybook(id);
      }}
      onActivate={(ids) => ids[0] && selectPlaybook(ids[0], true)}
      onItemContextMenu={(playbook, at) => page.rowMenu(playbook, at)}
      onKeyDown={(event, navigation) =>
        page.rowKey(event, navigation.focusedIndex)
      }
      empty={
        <MessagePresenter
          title="No playbooks yet"
          detail="A playbook is a list of steps you run on an issue: move it, take it, time it."
          action={{
            label: 'New playbook',
            onClick: () => void runCommand('playbooks.new', undefined),
          }}
        />
      }
      renderItem={(playbook, state) => (
        <PlaybookRowPresenter
          {...playbookRowView(playbook)}
          selected={state.selected}
          focused={state.focused}
          {...page.rowProps(playbook.id)}
        />
      )}
    />
  );
}
