import { Kbd, SearchField } from '../primitives';

interface CommandSearchPresenterProps {
  shortcut: string;
  /** Opens the command palette, where the typing happens. */
  onOpen: () => void;
}

export function CommandSearchPresenter({
  shortcut,
  onOpen,
}: CommandSearchPresenterProps) {
  return (
    <SearchField
      testId="command-search"
      label="Search issues or run a command"
      placeholder="Search issues, or type a command"
      onActivate={onOpen}
      trailing={<Kbd>{shortcut}</Kbd>}
    />
  );
}
