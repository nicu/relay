import { useMemo } from 'react';
import { useCaptures } from '../data/useCaptures';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import {
  CaptureRowPresenter,
  IssueCapturesPresenter,
  type CaptureRowView,
} from '../presenters/IssueCapturesPresenter';
import { captureRowView } from '../view-models/capture';
import { RailListContainer } from './RailListContainer';

/**
 * An issue's Captures (docs/plans/capture.md), in its rail: the captures
 * linked to it; nothing while none is. A row shows the capture in Inbox.
 */
export function IssueCapturesContainer({ issueKey }: { issueKey: string }) {
  const captures = useCaptures(issueKey).data;
  const now = useNow();
  const rows = useMemo(
    () => (captures ?? []).map((capture) => captureRowView(capture, now)),
    [captures, now],
  );
  if (rows.length === 0) return null;

  return (
    <IssueCapturesPresenter
      count={rows.length}
      list={
        <RailListContainer<CaptureRowView>
          items={rows}
          getKey={(row) => row.id}
          getLabel={(row) => row.label}
          label="Captures"
          renderItem={(row, state) => (
            <CaptureRowPresenter row={row} focused={state.focused} />
          )}
          onOpen={(row) => void runCommand('capture.show', { id: row.id })}
        />
      }
    />
  );
}
