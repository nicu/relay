import type { ReactNode } from 'react';
import { FilterBar, FilterCount, SearchField } from '../primitives';
import styles from './PluginViewBarPresenter.module.css';

/**
 * The bar over a plugin view's rows: its search, its filter (when it has
 * one) and how many rows show, in the filter bar's place.
 */
export function PluginViewBarPresenter({
  placeholder,
  search,
  onSearch,
  filter,
  count,
}: {
  placeholder: string;
  search: string;
  onSearch: (text: string) => void;
  /** The view's filter's pick. */
  filter?: ReactNode;
  /** `3 of 10` while searching, else `10`. */
  count: string;
}) {
  return (
    <FilterBar testId="plugin-view-bar" label="Search and filter">
      <span className={styles.search}>
        <SearchField
          testId="plugin-view-search"
          label="Search"
          placeholder={placeholder}
          value={search}
          onChange={onSearch}
        />
      </span>
      {filter}
      <FilterCount testId="plugin-view-count">{count}</FilterCount>
    </FilterBar>
  );
}
