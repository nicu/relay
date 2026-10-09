import type { Ref } from 'react';
import { Kbd, SearchField } from '../primitives';

interface CommandSearchPresenterProps {
  inputRef: Ref<HTMLInputElement>;
  query: string;
  shortcut: string;
  onQueryChange: (query: string) => void;
}

export function CommandSearchPresenter({
  inputRef,
  query,
  shortcut,
  onQueryChange,
}: CommandSearchPresenterProps) {
  return (
    <SearchField
      ref={inputRef}
      label="Search issues or run a command"
      placeholder="Search issues, or type a command"
      value={query}
      onChange={onQueryChange}
      trailing={<Kbd>{shortcut}</Kbd>}
    />
  );
}
