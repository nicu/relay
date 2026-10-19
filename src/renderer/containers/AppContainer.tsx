import { useLayoutEffect } from 'react';
import { useKeymap } from '../hooks/useKeymap';
import { useMouseNavigation } from '../hooks/useMouseNavigation';
import { useOnlineSignal } from '../hooks/useOnlineSignal';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTheme } from '../hooks/useTheme';
import { CommandPaletteContainer } from './CommandPaletteContainer';
import { MenuHostContainer } from './MenuHostContainer';
import { SetupContainer } from './SetupContainer';
import { WindowFrameContainer } from './WindowFrameContainer';

/**
 * Root of every window: theme, density and font size, keyboard shortcuts
 * and mouse back / forward,
 * then the window's screen.
 */
export function AppContainer() {
  const { platform, kind } = usePlatform();
  useTheme();
  useKeymap(platform);
  useMouseNavigation();
  useOnlineSignal();

  // tokens.css scales text and rows from these attributes (docs/settings.md).
  const { density, fontSize, accent } = useStore('app.preferences');
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.density = density;
    root.dataset.fontSize = String(fontSize);
    root.dataset.accent = accent;
  }, [density, fontSize, accent]);

  if (kind === 'setup')
    return (
      <>
        <SetupContainer />
        <MenuHostContainer />
      </>
    );
  return (
    <>
      <WindowFrameContainer />
      <CommandPaletteContainer />
      <MenuHostContainer />
    </>
  );
}
