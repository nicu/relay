import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderApp } from '../../../test/render';
import { ToastContainer } from '../ToastContainer';

it('opens a saved video from its toast, which stays until then', async () => {
  const bridge = globalThis.fakeBridge;
  bridge.setStore('app.toast', {
    id: 1,
    message: 'Saved a 0:42 · 1280×720 · 3.1 MB video of Book.',
    sticky: true,
    action: {
      label: 'Open',
      command: 'browser.openCapture',
      params: { id: 'capture-1' },
    },
  });
  const { user } = renderApp(<ToastContainer />);
  await user.click(await screen.findByTestId('toast-action'));
  expect(bridge.calls).toContainEqual({
    kind: 'command',
    name: 'browser.openCapture',
    params: { id: 'capture-1' },
  });
  // A sticky toast's action is its answer: it goes once acted on.
  expect(bridge.calls).toContainEqual(
    expect.objectContaining({ kind: 'command', name: 'app.dismissToast' }),
  );
});

it('runs a notice’s button, whatever command it names', async () => {
  const bridge = globalThis.fakeBridge;
  bridge.setStore('app.toast', {
    id: 2,
    message: 'Still working on INS-7?',
    sticky: true,
    action: {
      label: 'Start timer',
      // Main's: a window command runs in the window, never reaching the bridge.
      call: { id: 'timers.start', params: { key: 'INS-7' } },
    },
  });
  const { user } = renderApp(<ToastContainer />);
  await user.click(await screen.findByTestId('toast-action'));
  expect(bridge.calls).toContainEqual({
    kind: 'command',
    name: 'timers.start',
    params: { key: 'INS-7' },
  });
});
