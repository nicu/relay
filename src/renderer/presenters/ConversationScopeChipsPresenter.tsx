import { ScopeChip, Text } from '../primitives';

/**
 * The ask box's row of chips. A new chat's: the key `#` picked, removable,
 * and that it may read code. The window's chat: `+ Context`, which
 * mentions an issue as `#` does (its scope is its trail's).
 */
export function ConversationScopeChipsPresenter({
  picked,
  hasRepos,
  onClear,
  onContext,
}: {
  /** A new chat: the key it is about; none: My work. */
  picked?: string;
  hasRepos: boolean;
  onClear?: () => void;
  onContext?: () => void;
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
      {onContext && (
        <ScopeChip
          testId="composer-context"
          icon="plus"
          title="Mention an issue (#)"
          onClick={onContext}
        >
          Context
        </ScopeChip>
      )}
      {hasRepos && (
        <Text variant="age">Uses linked repositories when needed</Text>
      )}
    </>
  );
}
