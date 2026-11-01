import { expect } from 'vitest';
import { CONTROLS, controlsWithoutTestId } from './controls';

/** Fails, naming each one, if a control in `container` has no `data-testid`. */
export function expectEveryControlHasTestId(container: HTMLElement) {
  const offenders = controlsWithoutTestId(container, { controls: CONTROLS });
  expect(offenders, 'controls without a data-testid').toEqual([]);
}
