import type { KeyboardEvent, Ref } from 'react';
import { GhostButton, HeaderBar, Kbd, SearchField, Text } from '../primitives';
import styles from './AssistantHeaderPresenter.module.css';

interface AssistantHeaderPresenterProps {
  query: string;
  onQueryChange: (query: string) => void;
  searchRef?: Ref<HTMLInputElement>;
  onSearchKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** The key that puts the cursor in the search (`/`). */
  searchKey: string;
  onNew: () => void;
  newShortcut?: string;
  /** Skills: the Assistant's reusable asks (the Skills page). */
  onOpenSkills: () => void;
}

/**
 * The Assistant page's history column, over its list: `Assistant` …
 * `Skills` `+ New ⌘N`, then `Search chats  /`.
 */
export function AssistantHeaderPresenter({
  query,
  onQueryChange,
  searchRef,
  onSearchKeyDown,
  searchKey,
  onNew,
  newShortcut,
  onOpenSkills,
}: AssistantHeaderPresenterProps) {
  return (
    <>
      <HeaderBar
        testId="assistant-header"
        controls
        actions={
          <>
            <GhostButton
              testId="assistant-header-skills"
              icon="skill"
              label="Skills"
              onClick={onOpenSkills}
            />
            <GhostButton
              testId="assistant-header-new"
              icon="plus"
              label="New"
              shortcut={newShortcut}
              onClick={onNew}
            />
          </>
        }
      >
        <Text testId="assistant-header-title" variant="viewTitle" as="h1">
          Assistant
        </Text>
      </HeaderBar>
      <div className={styles.search}>
        <SearchField
          testId="assistant-header-search"
          ref={searchRef}
          label="Search chats"
          placeholder="Search chats"
          value={query}
          onChange={onQueryChange}
          onKeyDown={onSearchKeyDown}
          trailing={!query && <Kbd>{searchKey}</Kbd>}
        />
      </div>
    </>
  );
}
