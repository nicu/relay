// First: saved view state under the old app name moves to its new keys.
import './legacyStorage';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import { AppContainer } from './containers/AppContainer';
import { queryClient } from './data/client';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppContainer />
    </QueryClientProvider>
  </StrictMode>,
);
