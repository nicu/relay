import { useMemo } from 'react';
import { useCapture } from '../data/useCaptures';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { CapturePresenter } from '../presenters/CapturePresenter';
import { captureView } from '../view-models/capture';

/**
 * A capture's words in Inbox's panel (docs/plans/capture.md), read in full
 * (plain text only); nothing while it loads or once it's gone.
 */
export function CaptureContainer({ id }: { id: string }) {
  const capture = useCapture(id).data;
  const linkFor = useIssueLinks();
  const view = useMemo(
    () => (capture ? captureView(capture) : null),
    [capture],
  );
  if (!view) return null;
  return <CapturePresenter view={view} keyLink={linkFor} />;
}
