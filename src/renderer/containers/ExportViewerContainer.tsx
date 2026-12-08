import { useRef, useState } from 'react';
import type { CommandParams } from '../../shared/commands';
import { openPdfLabel, revealLabel } from '../../shared/window-frame';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useViewerChrome } from '../hooks/useTheme';
import { useViewerKeys } from '../hooks/useViewerKeys';
import { Viewer, type ViewerAction, type ViewerZoom } from '../primitives';
import { commandEntry } from '../view-models/commandEntry';

/**
 * A PDF a plugin made (Invoice's invoice, its work report), in Relay's
 * viewer, as an issue's images are: each page a picture, ← and → step
 * through them, + and − zoom, ⌘S saves it elsewhere, Esc closes. The bar's
 * Save as…, Show in Finder and Open in Preview act on the file Relay kept.
 */
export function ExportViewerContainer({
  request,
  onClose,
}: {
  request: CommandParams<'plugins.showExport'>;
  onClose: () => void;
}) {
  useViewerChrome();
  const { platform } = usePlatform();
  const openMenu = useContextMenu();
  const [index, setIndex] = useState(0);
  const zoom = useRef<ViewerZoom>(null);
  const { pages, plugin, name, title } = request;
  const file = { plugin, name };
  const save = () => void runCommand('plugins.saveExport', file);
  const reveal = () => void runCommand('plugins.revealExport', file);
  const open = () => void runCommand('plugins.openExport', file);
  const step = (by: number) => {
    if (pages[index + by]) setIndex(index + by);
  };
  useViewerKeys({ step, onClose, zoom, save });
  const shown = pages[index];
  if (!shown) return null;

  const actions: ViewerAction[] = [
    { part: 'save', icon: 'lucide:download', label: 'Save as…', onClick: save },
    {
      part: 'reveal',
      icon: 'lucide:folder-open',
      label: revealLabel(platform),
      onClick: reveal,
    },
  ];
  const showMenu = () =>
    void openMenu([
      { header: name },
      commandEntry('plugins.saveExport', save, {
        label: 'Save as…',
        accelerator: 'CmdOrCtrl+S',
      }),
      commandEntry('plugins.revealExport', reveal, {
        label: revealLabel(platform),
      }),
      commandEntry('plugins.openExport', open, {
        label: openPdfLabel(platform),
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
      more={actions}
      action={{
        part: 'open',
        icon: 'external',
        label: openPdfLabel(platform),
        onClick: open,
      }}
      onClose={onClose}
    />
  );
}
