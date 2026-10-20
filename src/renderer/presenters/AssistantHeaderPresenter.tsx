import type { KeyboardEvent, Ref } from 'react';
import {
  FilterBar,
  FilterCount,
  GhostButton,
  HeaderBar,
  SearchField,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';
import styles from './AssistantHeaderPresenter.module.css';

export type ConversationsFilter = 'all' | 'issue' | 'general' | 'scheduled';

export const CONVERSATIONS_FILTERS: SegmentedOption<ConversationsFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'issue', label: 'Issues' },
  { value: 'general', label: 'General' },
  { value: 'scheduled', label: 'Scheduled' },
];

interface AssistantHeaderPresenterProps {
  count: number;
  filter: ConversationsFilter;
  onFilterChange: (filter: ConversationsFilter) => void;
  query: string;
  onQueryChange: (query: string) => void;
  searchRef?: Ref<HTMLInputElement>;
  onSearchKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** "3 of 12", while searching or filtered. */
  shown?: string;
  onNew: () => void;
  newShortcut?: string;
  onRecipes: () => void;
}

/**
 * `Assistant 12` … `+ New conversation` `Recipes`
 * `All | Issues | General | Scheduled`, over a bar with the search.
 */
export function AssistantHeaderPresenter({
  count,
  filter,
  onFilterChange,
  query,
  onQueryChange,
  searchRef,
  onSearchKeyDown,
  shown,
  onNew,
  newShortcut,
  onRecipes,
}: AssistantHeaderPresenterProps) {
  return (
    <>
      <HeaderBar
        controls
        actions={
          <>
            <GhostButton
              icon="plus"
              label="New conversation"
              shortcut={newShortcut}
              onClick={onNew}
            />
            <GhostButton icon="sparkle" label="Recipes" onClick={onRecipes} />
            <Segmented
              label="Show conversations"
              options={CONVERSATIONS_FILTERS}
              value={filter}
              onChange={onFilterChange}
            />
          </>
        }
      >
        <Text variant="viewTitle" as="h1">
          Assistant
        </Text>
        <Text variant="count">{count}</Text>
      </HeaderBar>
      <FilterBar label="Search conversations">
        <span className={styles.search}>
          <SearchField
            ref={searchRef}
            label="Search conversations"
            placeholder="Search titles, issues and messages"
            value={query}
            onChange={onQueryChange}
            onKeyDown={onSearchKeyDown}
          />
        </span>
        {shown && <FilterCount>{shown}</FilterCount>}
      </FilterBar>
    </>
  );
}
