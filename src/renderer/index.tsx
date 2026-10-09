import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import { AppContainer } from './containers/AppContainer';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <AppContainer />
  </StrictMode>,
);
