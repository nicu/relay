import { useEffect, useRef } from 'react';
import { runCommand } from '../hooks/useCommands';
import { useElementHeight } from '../hooks/useElementHeight';
import { SpotlightLayout } from '../layouts/SpotlightLayout';
import { QuickOpenContainer } from './QuickOpenContainer';

/**
 * The spotlight's window (docs/ui-structure.md › Windows): Go to issue as
 * its whole content, the window as tall as it (`spotlight.resize`), so the
 * frosted glass behind fits it.
 */
export function SpotlightContainer() {
  const palette = useRef<HTMLDivElement>(null);
  const height = useElementHeight(palette);
  useEffect(() => {
    if (height > 0) void runCommand('spotlight.resize', { height });
  }, [height]);
  return (
    <SpotlightLayout
      paletteRef={palette}
      palette={<QuickOpenContainer standalone />}
      onPressOutside={() => void runCommand('spotlight.hide', undefined)}
    />
  );
}
