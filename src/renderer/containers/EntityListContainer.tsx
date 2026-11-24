import type { ReactNode } from 'react';
import type { EntityListPage } from '../hooks/useEntityListPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useTokenPx } from '../hooks/useTokenPx';
import type { VirtualListItemState } from '../hooks/useVirtualList';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { VirtualListContainer } from './VirtualListContainer';

/**
 * A list page's list (`useEntityListPage`: Rules, Skills, Playbooks,
 * Errors, Captures), or what stands in for it while it can't show: the
 * loader, the read's error, `empty`.
 */
export function EntityListContainer<T, R = T>({
  page,
  read,
  noun,
  label,
  rowToken = '--list-row-h',
  measure,
  getKey,
  getLabel,
  empty,
  renderItem,
}: {
  page: EntityListPage<T, R>;
  /** The page's read. */
  read: { status: string; error?: string; loaded: boolean };
  /** What it lists, in lower case: "Loading errors". */
  noun: string;
  /** The list's accessible name. */
  label: string;
  /** A row's height (`measure`: its least). */
  rowToken?: `--${string}`;
  /** Rows wrap: measured. */
  measure?: boolean;
  getKey: (row: R) => string;
  /** What typing finds a row by. */
  getLabel: (row: R) => string;
  empty: ReactNode;
  renderItem: (row: R, state: VirtualListItemState) => ReactNode;
}) {
  const rowHeight = useTokenPx(rowToken);
  const phase = useLoaderVisible(read.status === 'loading');
  if (phase !== 'content') {
    return (
      phase === 'loader' && <Loader size="page" label={`Loading ${noun}…`} />
    );
  }
  if (read.status === 'error' && !read.loaded) {
    return (
      <MessagePresenter
        title={`Couldn’t load ${noun}`}
        detail={read.error}
        tone="error"
      />
    );
  }
  const { list } = page;
  return (
    <VirtualListContainer<R>
      handleRef={list.handleRef}
      items={list.rows}
      getKey={getKey}
      estimateSize={() => rowHeight}
      measure={measure}
      multiple={list.multiple}
      isSelectable={list.isSelectable}
      skipUnselectable
      label={label}
      getLabel={getLabel}
      selection={list.selection}
      onSelectionChange={list.onSelectionChange}
      onActivate={list.onActivate}
      onItemContextMenu={list.onItemContextMenu}
      onKeyDown={(event, navigation) =>
        list.onKeyDown(event, navigation.focusedIndex)
      }
      empty={empty}
      renderItem={renderItem}
    />
  );
}
