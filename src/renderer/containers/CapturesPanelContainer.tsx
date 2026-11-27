import { useCaptures } from '../data/useCaptures';
import { revealLabel } from '../../shared/window-frame';
import { captureCommands } from '../hooks/useCapturesPage';
import { useCapturesCursor } from '../hooks/useCapturesCursor';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { Icon } from '../primitives';
import { CAPTURE_KINDS } from '../view-models/capturesPage';
import { CaptureDetailContainer } from './CaptureDetailContainer';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { PagePanelContainer } from './PagePanelContainer';

/**
 * The Captures page's right side: the selected capture (its picture, video
 * or findings, and its facts), with Open, Show in Finder, Copy, Attach to
 * issue and Delete on
 * the header's toolbar, each a command.
 */
export function CapturesPanelContainer() {
  const cursor = useCapturesCursor();
  const { shortcutFor, platform } = usePlatform();
  const capture =
    useCaptures().data?.find((c) => c.id === cursor.current) ?? null;
  if (!capture) return <EmptyPanelPresenter kind="capture" />;
  const page = {
    label: CAPTURE_KINDS[capture.kind],
    lead: <Icon name="lucide:camera" size="sm" />,
    body: <CaptureDetailContainer capture={capture} />,
    padded: true,
    tools: [
      {
        icon: 'lucide:external-link' as const,
        label: 'Open',
        onClick: () => captureCommands.open(capture),
      },
      {
        icon: 'lucide:folder' as const,
        label: revealLabel(platform),
        onClick: () => captureCommands.reveal(capture),
      },
      ...(capture.kind === 'screenshot'
        ? [
            {
              icon: 'copy' as const,
              label: 'Copy screenshot',
              onClick: () => captureCommands.copy(capture),
            },
          ]
        : []),
      {
        icon: 'paperclip' as const,
        label: 'Attach to issue…',
        onClick: () => void runCommand('captures.attachSelected', undefined),
      },
      {
        icon: 'trash' as const,
        label: 'Delete capture',
        shortcut: shortcutFor('captures.deleteSelected'),
        onClick: () => void runCommand('captures.deleteSelected', undefined),
      },
    ],
  };
  return <PagePanelContainer page={page} />;
}
