import { useCaptures } from '../data/useCaptures';
import { captureCommands } from '../hooks/useCapturesPage';
import { useCapturesCursor } from '../hooks/useCapturesCursor';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { Icon } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { CAPTURE_KINDS } from '../view-models/capturesPage';
import { CaptureDetailContainer } from './CaptureDetailContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * The Captures page's right panel: the selected capture (its picture, video
 * or findings, and its facts), with Open, Show in Finder, Copy and Delete on
 * the header's toolbar, each a command.
 */
export function CapturesPanelContainer() {
  const cursor = useCapturesCursor();
  const { shortcutFor } = usePlatform();
  const capture =
    useCaptures().data?.find((c) => c.id === cursor.current) ?? null;
  const page = {
    label: capture ? CAPTURE_KINDS[capture.kind] : 'Capture',
    lead: <Icon name="lucide:camera" size="sm" />,
    body: <CaptureDetailContainer capture={capture} />,
    padded: true,
    tools: capture
      ? [
          {
            icon: 'lucide:external-link' as const,
            label: 'Open',
            onClick: () => captureCommands.open(capture),
          },
          {
            icon: 'lucide:folder' as const,
            label: 'Show in Finder',
            onClick: () => captureCommands.reveal(capture),
          },
          ...(capture.kind === 'screenshot'
            ? [
                {
                  icon: 'copy' as const,
                  label: 'Copy Screenshot',
                  onClick: () => captureCommands.copy(capture),
                },
              ]
            : []),
          {
            icon: 'trash' as const,
            label: 'Delete Capture',
            shortcut: shortcutFor('captures.deleteSelected'),
            onClick: () =>
              void runCommand('captures.deleteSelected', undefined),
          },
        ]
      : [],
  };
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, null)}
      reset={cursor.current}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={null}
        />
      )}
    />
  );
}
