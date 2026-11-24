import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { queryClient } from '../renderer/data/client';

/**
 * Renders as the app does, with a user to act and the fake bridge to steer.
 * When the test ends, every control still on screen must have a test id
 * (`expectEveryControlHasTestId`, run by setup.ts before its cleanup).
 */
export function renderApp(ui: ReactElement) {
  queryClient.clear();
  globalThis.checkTestIds = true;
  return {
    user: userEvent.setup(),
    bridge: globalThis.fakeBridge,
    ...render(
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
    ),
  };
}
