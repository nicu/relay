import { ScopeChip, Text } from '../primitives';

/**
 * A new chat's row in the ask box: the key `#` picked, removable, and that
 * it may read code.
 */
export function ConversationScopeChipsPresenter({
  picked,
  hasRepos,
  onClear,
}: {
  /** The key the chat is about; none: My work. */
  picked?: string;
  hasRepos: boolean;
  onClear: () => void;
}) {
  return (
    <>
      {picked && (
        <ScopeChip
          on
          mono
          icon="close"
          title="Ask about My work instead"
          onClick={onClear}
        >
          {picked}
        </ScopeChip>
      )}
      {hasRepos && (
        <Text variant="age">Uses linked repositories when needed</Text>
      )}
    </>
  );
}
