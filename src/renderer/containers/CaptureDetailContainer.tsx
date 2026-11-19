import { captureUrl, type Capture } from '../../shared/captures';
import { captureCommands } from '../hooks/useCapturesPage';
import {
  CaptureDetailPresenter,
  type CapturePreview,
} from '../presenters/CaptureDetailPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import {
  captureFacts,
  captureSubject,
  recordingSections,
} from '../view-models/capturesPage';

/** One capture in full: what it shows, and its facts. */
export function CaptureDetailContainer({
  capture,
}: {
  capture: Capture | null;
}) {
  if (!capture) {
    return (
      <MessagePresenter
        title="No capture selected"
        detail="Pick one in the list to see it here."
      />
    );
  }
  const name = captureSubject(capture);
  const preview: CapturePreview =
    capture.kind === 'screenshot'
      ? {
          kind: 'screenshot',
          src: captureUrl(capture.id),
          name,
          onOpen: () => captureCommands.open(capture),
        }
      : capture.kind === 'video'
        ? { kind: 'video', src: captureUrl(capture.id), name }
        : { kind: 'recording', sections: recordingSections(capture) };
  return (
    <CaptureDetailPresenter preview={preview} facts={captureFacts(capture)} />
  );
}
