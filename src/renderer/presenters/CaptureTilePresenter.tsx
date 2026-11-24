import { AttachmentTile } from '../primitives';
import type {
  CaptureActions,
  CaptureTileView,
} from '../view-models/conversationEntries';

/**
 * A capture Relay kept, as the attachments' tile: a screenshot's picture,
 * or a recording's or a video's file and its line.
 */
export function CaptureTilePresenter({
  capture,
  actions,
}: {
  capture: CaptureTileView;
  actions: CaptureActions;
}) {
  return (
    <AttachmentTile
      testId="turn-call-capture"
      name={capture.name}
      meta={capture.meta}
      src={capture.src}
      video={!!capture.video}
      title={capture.title}
      onOpen={() => actions.onOpenCapture(capture)}
      onMenu={(at) => actions.onCaptureMenu(capture, at)}
    />
  );
}
