import type { ErrorEntry } from '../../shared/errors';
import { selectError } from '../hooks/useErrorsCursor';
import { errorCommands, type ErrorsPage } from '../hooks/useErrorsPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { useTokenPx } from '../hooks/useTokenPx';
import { ErrorRowPresenter } from '../presenters/ErrorRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { errorRowView } from '../view-models/errorsPage';
import { VirtualListContainer } from './VirtualListContainer';

/** The Errors page's list, or what stands in for it while it can't show. */
export function ErrorsListContainer({ page }: { page: ErrorsPage }) {
  const { errors, all, openId } = page;
  const rowHeight = useTokenPx('--list-row-h');
  const now = useNow();
  const phase = useLoaderVisible(errors.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' && <Loader size="page" label="Loading errors" />;
  }
  if (errors.status === 'error' && !errors.data) {
    return (
      <MessagePresenter
        title="Couldn’t load errors"
        detail={errors.error}
        tone="error"
      />
    );
  }
  const none = (errors.data?.total ?? 0) === 0;
  return (
    <VirtualListContainer<ErrorEntry>
      handleRef={page.listRef}
      items={all}
      getKey={(entry) => String(entry.id)}
      estimateSize={() => rowHeight}
      multiple={false}
      label="Errors"
      getLabel={(entry) => entry.message}
      selection={openId ? new Set([openId]) : new Set<string>()}
      onSelectionChange={(next) => {
        const id = [...next][0];
        if (id) selectError(id);
      }}
      onActivate={(ids) => {
        const entry = all.find((e) => String(e.id) === ids[0]);
        if (entry) errorCommands.openIssue(entry);
      }}
      onItemContextMenu={(entry, at) => page.rowMenu(entry, at)}
      onKeyDown={(event, navigation) =>
        page.rowKey(event, navigation.focusedIndex)
      }
      empty={
        <MessagePresenter
          title={none ? 'No errors' : 'No errors here'}
          detail={
            none
              ? 'Changes Jira refuses, sync failures and plugin crashes show up here, to read again any time.'
              : 'Pick another source to see the rest.'
          }
        />
      }
      renderItem={(entry, state) => (
        <ErrorRowPresenter
          {...errorRowView(entry, now)}
          selected={state.selected}
          focused={state.focused}
        />
      )}
    />
  );
}
