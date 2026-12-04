import { useRef, useState } from 'react';
import { useViewerChrome } from '../hooks/useTheme';
import { useViewerKeys } from '../hooks/useViewerKeys';
import { Viewer, type ViewerZoom } from '../primitives';

/**
 * A plugin setting's choices as pictures (its Preview: templates), in
 * Relay's viewer, as an issue's images are: ← and → step through them, + and
 * − zoom, Esc closes. Its button picks the one shown.
 */
export function PluginPreviewsContainer({
  label,
  previews,
  start,
  onUse,
  onClose,
}: {
  /** What's chosen: "Template". */
  label: string;
  previews: { choice: string; image: string }[];
  /** The choice to show first: the one picked now. */
  start: string;
  onUse: (choice: string) => void;
  onClose: () => void;
}) {
  useViewerChrome();
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      previews.findIndex((one) => one.choice === start),
    ),
  );
  const zoom = useRef<ViewerZoom>(null);
  const shown = previews[index];
  const step = (by: number) => {
    if (previews[index + by]) setIndex(index + by);
  };
  useViewerKeys({ step, onClose, zoom });
  if (!shown) return null;

  return (
    <Viewer
      testId="plugin-previews"
      src={shown.image}
      kind="image"
      zoomRef={zoom}
      name={shown.choice}
      meta={`${label} · sample data`}
      position={
        previews.length > 1 ? `${index + 1} of ${previews.length}` : undefined
      }
      onPrevious={index > 0 ? () => step(-1) : undefined}
      onNext={index < previews.length - 1 ? () => step(1) : undefined}
      action={{
        part: 'use',
        icon: 'check',
        label: `Use ${shown.choice}`,
        onClick: () => onUse(shown.choice),
      }}
      onClose={onClose}
    />
  );
}
