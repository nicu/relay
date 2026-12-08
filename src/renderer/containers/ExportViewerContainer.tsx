import { useRef, useState } from 'react';
import type { CommandParams } from '../../shared/commands';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useViewerChrome } from '../hooks/useTheme';
import { useViewerKeys } from '../hooks/useViewerKeys';
import { Viewer, type ViewerZoom } from '../primitives';
import { commandEntry } from '../view-models/commandEntry';

/**
 * A PDF a plugin made (Invoice's invoice, its work report), in Relay's
 * viewer, as an issue's images are: each page a picture, ← and → step
 * through them, + and − zoom, ⌘S saves it, Esc closes. Save as… copies the
 * file Relay kept where the user picks.
 */
export function ExportViewerContainer({
  request,
  onClose,
}: {
  request: CommandParams<'plugins.showExport'>;
  onClose: () => void;
}) {
  useViewerChrome();
  const openMenu = useContextMenu();
  const [index, setIndex] = useState(0);
  const zoom = useRef<ViewerZoom>(null);
  const { pages, plugin, name, title } = request;
  const save = () => void runCommand('plugins.saveExport', { plugin, name });
  const step = (by: number) => {
    if (pages[index + by]) setIndex(index + by);
  };
  useViewerKeys({ step, onClose, zoom, save });
  const shown = pages[index];
  if (!shown) return null;

  const showMenu = () =>
    void openMenu([
      { header: name },
      commandEntry('plugins.saveExport', save, {
        label: 'Save as…',
        accelerator: 'CmdOrCtrl+S',
      }),
    ]);

  return (
    <Viewer
      testId="export-viewer"
      src={shown}
      kind="image"
      zoomRef={zoom}
      onMenu={showMenu}
      name={name}
      meta={title}
      position={
        pages.length > 1 ? `Page ${index + 1} of ${pages.length}` : undefined
      }
      onPrevious={index > 0 ? () => step(-1) : undefined}
      onNext={index < pages.length - 1 ? () => step(1) : undefined}
      action={{
        part: 'save',
        icon: 'lucide:download',
        label: 'Save as…',
        onClick: save,
      }}
      onClose={onClose}
    />
  );
}
