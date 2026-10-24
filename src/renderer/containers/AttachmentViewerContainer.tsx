import { useViewerChrome } from '../hooks/useTheme';
import { useEffect, useRef, useState } from 'react';
import { attachmentUrl, viewerKind } from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import { formatAge, formatBytes } from '../../shared/format';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { floatingLayerOf, Viewer } from '../primitives';

/**
 * An issue's images and videos, one at a time over the window: ← and → step
 * through them, Space plays and pauses a video, Esc closes. While it's open,
 * no other key reaches the page, so list shortcuts don't act on what's
 * underneath.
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
  const keys = useRef({ step, togglePlay, onClose });
  keys.current = { step, togglePlay, onClose };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // ⌘ / Ctrl shortcuts (quit, copy, close window) still work.
      if (event.metaKey || event.ctrlKey) return;
      // A menu or popover over it has the keys.
      if (floatingLayerOf(event.target)) return;
      const { key } = event;
      if (key === 'Tab' || key === 'Enter') return;
      // Space presses a focused button; anywhere else it plays and pauses.
      if (key === ' ' && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Escape') keys.current.onClose();
      else if (key === 'ArrowLeft') keys.current.step(-1);
      else if (key === 'ArrowRight') keys.current.step(1);
      else if (key === ' ') keys.current.togglePlay();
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
