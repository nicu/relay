import type { Playbook } from '../../shared/playbooks';
import { runCommand } from '../hooks/useCommands';
import type { PlaybooksPage } from '../hooks/usePlaybooksPage';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { PlaybookRowPresenter } from '../presenters/PlaybookRowPresenter';
import { playbookRowView } from '../view-models/playbooksPage';
import { EntityListContainer } from './EntityListContainer';

/** The Playbooks page's list, on the list pages' container. */
export function PlaybooksListContainer({ page }: { page: PlaybooksPage }) {
  return (
    <EntityListContainer<Playbook>
      page={page}
      read={{ status: 'ready', loaded: true }}
      noun="playbooks"
      label="Playbooks"
      rowToken="--entry-row-min-h"
      measure
      getKey={(playbook) => playbook.id}
      getLabel={(playbook) => playbook.name}
      empty={
        <MessagePresenter
          title="No playbooks yet"
          detail="A playbook is a list of steps you run on an issue: move it, take it, time it."
          action={{
            label: 'New playbook',
            onClick: () =>
              void runCommand('automation.new', { kind: 'playbook' }),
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
