import { useEffect, useRef, useState } from 'react';
import { attachmentUrl } from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import { formatAge, formatBytes } from '../../shared/format';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { Viewer } from '../primitives';

/**
 * An issue's images, one at a time over the window: ← and → step through
 * them, Esc closes. While it's open, no other key reaches the page, so list
 * shortcuts don't act on what's underneath.
 */
export function AttachmentViewerContainer({
  images,
  startId,
  onClose,
}: {
  /** The issue's images, in order. */
  images: Attachment[];
  /** The one to show first. */
  startId: string;
  onClose: () => void;
}) {
  const now = useNow();
  const [id, setId] = useState(startId);
  const index = images.findIndex((image) => image.id === id);
  const image = images[index];

  const step = (by: number) => {
    const next = images[index + by];
    if (next) setId(next.id);
  };
  const keys = useRef({ step, onClose });
  keys.current = { step, onClose };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // ⌘ / Ctrl shortcuts (quit, copy, close window) still work.
      if (event.metaKey || event.ctrlKey) return;
      const { key } = event;
      if (key === 'Tab' || key === 'Enter' || key === ' ') return;
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Escape') keys.current.onClose();
      else if (key === 'ArrowLeft') keys.current.step(-1);
      else if (key === 'ArrowRight') keys.current.step(1);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // The image went away (a refresh removed it): nothing to show.
  useEffect(() => {
    if (!image) onClose();
  }, [image, onClose]);
  if (!image) return null;

  return (
    <Viewer
      src={attachmentUrl(image.id, 'full')}
      name={image.filename}
      meta={[
        formatBytes(image.size),
        image.author,
        formatAge(image.createdAt, now),
      ]
        .filter(Boolean)
        .join(' · ')}
      position={
        images.length > 1 ? `${index + 1} of ${images.length}` : undefined
      }
      onPrevious={index > 0 ? () => step(-1) : undefined}
      onNext={index < images.length - 1 ? () => step(1) : undefined}
      onOpenInJira={() =>
        void runCommand('attachments.openInJira', { id: image.id })
      }
      onClose={onClose}
    />
  );
}
