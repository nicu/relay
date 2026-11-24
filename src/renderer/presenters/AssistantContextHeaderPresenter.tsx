import { HeaderBar, Text, ToolButton } from '../primitives';
import type { ContextScopeView } from '../view-models/assistantContext';

/**
 * The context column's header, `Context`, then its toolbar row: the scope
 * on the left; Open (the issue, the epic, My work) on the right.
 */
export function AssistantContextHeaderPresenter({
  scope,
  onOpen,
  openLabel,
}: {
  scope: ContextScopeView;
  /** None while there's nothing to open (a new chat, nothing picked). */
  onOpen?: () => void;
  /** Its tooltip ("Open PAY-12"). */
  openLabel?: string;
}) {
  return (
    <>
      <HeaderBar testId="assistant-context-header" dense>
        <Text testId="assistant-context-title" variant="windowTitle">
          Context
        </Text>
      </HeaderBar>
      <HeaderBar
        testId="assistant-context-toolbar"
        toolbar
        actions={
          <>
            <ToolButton
              testId="assistant-context-open"
              size="header"
              icon="arrow-up-right"
              label={openLabel ?? 'Open'}
              disabled={!onOpen}
              onClick={onOpen}
            />
          </>
        }
      >
        <Text
          testId="assistant-context-scope"
          variant={scope.isKey ? 'issueKey' : 'age'}
          truncate
        >
          {scope.label}
        </Text>
      </HeaderBar>
    </>
  );
}
