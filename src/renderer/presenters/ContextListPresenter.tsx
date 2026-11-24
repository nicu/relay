import type { ReactNode } from 'react';
import { RailHint, RailSection, Text } from '../primitives';

/**
 * A section of rows (a `RailListContainer`): Fields, Used in this chat,
 * Mentioned, Epics, Recently open; a quiet note under them.
 */
export function ContextListPresenter({
  title,
  count,
  list,
  hint,
}: {
  title: string;
  count?: number;
  list: ReactNode;
  hint?: string;
}) {
  return (
    <RailSection
      testId={{ id: 'assistant-context-list', 'data-section': title }}
      title={title}
      count={count}
    >
      {list}
      {hint && (
        <RailHint>
          <Text testId="assistant-context-list-hint" variant="meta">
            {hint}
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}
