import { ScopeChip, Text } from '../primitives';

/**
 * The ask box's row of chips. A new chat's: that it may read code. The
 * window's chat: `+ Context`, which tags an issue as `#` does.
 */
export function ConversationScopeChipsPresenter({
  hasRepos,
  onContext,
}: {
  hasRepos: boolean;
  onContext?: () => void;
}) {
  return (
    <>
      {onContext && (
        <ScopeChip
          testId="composer-context"
          icon="plus"
          title="Tag an issue (#)"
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
