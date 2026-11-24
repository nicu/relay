import { useViewerChrome } from '../hooks/useTheme';
import { commandEntry } from '../view-models/commandEntry';
import { useEffect, useRef, useState } from 'react';
import {
  attachmentUrl,
  copyableImage,
  viewerKind,
} from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import { formatAge, formatBytes } from '../../shared/format';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useNow } from '../hooks/useNow';
import { floatingLayerOf, Viewer, type ViewerZoom } from '../primitives';

/**
 * An issue's images and videos, one at a time over the window: ← and → step
 * through them, Space plays and pauses a video, + and − zoom an image, 0
 * fits it again and 1 shows it at 100%, ⌘C copies it, Esc closes. While it's open, no other key
 * reaches the page, so list shortcuts don't act on what's underneath.
 */
export function AttachmentViewerContainer({
  items,
  startId,
  onClose,
}: {
  /** The issue's images and videos the viewer shows, in order. */
  items: Attachment[];
  /** The one to show first. */
  startId: string;
  onClose: () => void;
}) {
  const now = useNow();
  // Dark from edge to edge: Windows' caption buttons too.
  useViewerChrome();
  const [id, setId] = useState(startId);
  const index = items.findIndex((item) => item.id === id);
  const item = items[index];
  const kind = item ? viewerKind(item) : null;
  const video = useRef<HTMLVideoElement>(null);
  const zoom = useRef<ViewerZoom>(null);
  const openMenu = useContextMenu();

  const copy = () => {
    if (item && copyableImage(item))
      void runCommand('attachments.copyImage', { id: item.id });
  };
  const showMenu = () => {
    if (!item) return;
    const shown = zoom.current;
    void openMenu([
      { header: item.filename },
      {
        label: 'Copy image',
        accelerator: 'CmdOrCtrl+C',
        enabled: copyableImage(item),
        run: copy,
      },
      { separator: true },
      {
        label: 'Fit to window',
        accelerator: '0',
        enabled: !!shown && !shown.fitted,
        run: () => zoom.current?.fit(),
      },
      {
        label: 'Actual size',
        accelerator: '1',
        enabled: !!shown && !shown.actual,
        run: () => zoom.current?.actualSize(),
      },
      { separator: true },
      commandEntry(
        'attachments.openInJira',
        () => void runCommand('attachments.openInJira', { id: item.id }),
        { label: 'Open in Jira' },
      ),
    ]);
  };

  const step = (by: number) => {
    const next = items[index + by];
    if (next) setId(next.id);
  };
  const togglePlay = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => undefined);
    else element.pause();
  };
  const keys = useRef({ step, togglePlay, copy, onClose });
  keys.current = { step, togglePlay, copy, onClose };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A menu or popover over it has the keys.
      if (floatingLayerOf(event.target)) return;
      const { key } = event;
      // ⌘C copies the image; other ⌘ / Ctrl shortcuts (quit, close window)
      // still work.
      if (event.metaKey || event.ctrlKey) {
        if (key.toLowerCase() !== 'c' || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        keys.current.copy();
        return;
      }
      if (key === 'Tab' || key === 'Enter') return;
      // Space presses a focused button; anywhere else it plays and pauses.
      if (key === ' ' && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Escape') keys.current.onClose();
      else if (key === 'ArrowLeft') keys.current.step(-1);
      else if (key === 'ArrowRight') keys.current.step(1);
      else if (key === ' ') keys.current.togglePlay();
      else if (key === '+' || key === '=') zoom.current?.zoomIn();
      else if (key === '-') zoom.current?.zoomOut();
      else if (key === '0') zoom.current?.fit();
      else if (key === '1') zoom.current?.actualSize();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // The item went away (a refresh removed it): nothing to show.
  useEffect(() => {
    if (!item || !kind) onClose();
  }, [item, kind, onClose]);
  if (!item || !kind) return null;

  return (
    <Viewer
      src={attachmentUrl(item.id, 'full')}
      kind={kind}
      videoRef={video}
      zoomRef={zoom}
      onMenu={kind === 'image' ? showMenu : undefined}
      name={item.filename}
      meta={[
        formatBytes(item.size),
        item.author,
        formatAge(item.createdAt, now),
      ]
        .filter(Boolean)
        .join(' · ')}
      position={
        items.length > 1 ? `${index + 1} of ${items.length}` : undefined
      }
      onPrevious={index > 0 ? () => step(-1) : undefined}
      onNext={index < items.length - 1 ? () => step(1) : undefined}
      onOpenInJira={() =>
        void runCommand('attachments.openInJira', { id: item.id })
      }
      onClose={onClose}
    />
  );
}
