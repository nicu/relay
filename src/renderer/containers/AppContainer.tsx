import { useKeymap } from '../hooks/useKeymap';
import { usePlatform } from '../hooks/usePlatform';
import { useTheme } from '../hooks/useTheme';
import { SetupContainer } from './SetupContainer';
import { WindowFrameContainer } from './WindowFrameContainer';

/** Root of every window: theme, keyboard shortcuts, then the window's screen. */
export function AppContainer() {
  const { platform, kind } = usePlatform();
  useTheme();
  useKeymap(platform);

  return kind === 'setup' ? <SetupContainer /> : <WindowFrameContainer />;
}
