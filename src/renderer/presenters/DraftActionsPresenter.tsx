import { Button, Divider, ToolButton } from '../primitives';
import type { DraftActions } from '../view-models/draftActions';

/**
 * `🗑 [Publish] |` first in a draft's header: its page's and a side
 * panel's. Publish is the primary action.
 */
export function DraftActionsPresenter({ onPublish, onDiscard }: DraftActions) {
  return (
    <>
      <ToolButton
        size="header"
        testId="draft-discard"
        icon="trash"
        label="Discard draft"
        onClick={onDiscard}
      />
      <Button
        testId="draft-publish"
        variant="primary"
        size="sm"
        onClick={onPublish}
      >
        Publish
      </Button>
      <Divider vertical />
    </>
  );
}
