import type { ErrorEntry } from '../../shared/errors';
import type { ErrorsPage } from '../hooks/useErrorsPage';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { ErrorRowPresenter } from '../presenters/ErrorRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { errorRowView } from '../view-models/errorsPage';
import { EntityListContainer } from './EntityListContainer';
import { useStore } from '../hooks/useStore';

/** The Errors page's list, on the list pages' container. */
export function ErrorsListContainer({ page }: { page: ErrorsPage }) {
  const { errors } = page;
  const now = useNow();
  const linkFor = useIssueLinks();
  const { timeFormat } = useStore('app.preferences');
  const none = (errors.data?.total ?? 0) === 0;
  return (
    <EntityListContainer<ErrorEntry>
      page={page}
      read={{
        status: errors.status,
        error: errors.error,
        loaded: !!errors.data,
      }}
      noun="errors"
      label="Errors"
      getKey={(entry) => String(entry.id)}
      getLabel={(entry) => entry.message}
      empty={
        <MessagePresenter
          title={none ? 'No errors yet' : 'No errors here'}
          detail={
            none
              ? 'Changes Jira refuses, sync failures and plugin crashes show up here, to read again any time.'
              : 'Pick another source to see the rest.'
          }
        />
      }
      renderItem={(entry, state) => (
        <ErrorRowPresenter
          {...errorRowView(entry, now, timeFormat)}
          keyLink={entry.key ? linkFor(entry.key) : undefined}
          selected={state.selected}
          focused={state.focused}
        />
      )}
    />
  );
}
