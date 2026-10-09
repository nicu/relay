import { useAppCommands } from '../hooks/useAppCommands';
import { useTheme } from '../hooks/useTheme';
import { WindowFrameContainer } from './WindowFrameContainer';

export function AppContainer() {
  const { setPreference } = useTheme();

  useAppCommands({
    'theme:system': () => setPreference('system'),
    'theme:graphite': () => setPreference('graphite'),
    'theme:paper': () => setPreference('paper'),
  });

  return <WindowFrameContainer />;
}
