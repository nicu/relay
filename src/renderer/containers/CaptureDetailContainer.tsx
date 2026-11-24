import { captureUrl, type Capture } from '../../shared/captures';
import { captureCommands } from '../hooks/useCapturesPage';
import {
  CaptureDetailPresenter,
  type CapturePreview,
} from '../presenters/CaptureDetailPresenter';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import {
  captureFacts,
  captureSubject,
  recordingSections,
} from '../view-models/capturesPage';
import { useStore } from '../hooks/useStore';

/** One capture in full: what it shows, and its facts. */
export function CaptureDetailContainer({
  capture,
}: {
  capture: Capture | null;
}) {
  const { timeFormat } = useStore('app.preferences');
  if (!capture) {
    return <EmptyPanelPresenter kind="capture" />;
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
    <CaptureDetailPresenter
      preview={preview}
      facts={captureFacts(capture, timeFormat)}
    />
  );
}
