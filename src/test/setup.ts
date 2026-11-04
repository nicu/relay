import '@testing-library/jest-dom/vitest';
import { faker } from '@faker-js/faker';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { createFakeBridge, type FakeBridge } from './bridge';

declare global {
  // eslint-disable-next-line no-var
  var fakeBridge: FakeBridge;
}

// `@vitest-environment node` tests (src/main) have no DOM and no bridge.
const hasDom = typeof window !== 'undefined';
const fake = createFakeBridge();
globalThis.fakeBridge = fake;

// jsdom has no layout: lists window to a screenful, and tokens have no value.
vi.mock('../renderer/hooks/useTokenPx', () => ({
  useTokenPx: () => 32,
}));

if (hasDom) {
  // Before any renderer module loads: several subscribe to the bridge on import.
  Object.defineProperty(window, 'relay', { value: fake.bridge });

  // What jsdom doesn't have and the app's layout code asks for.
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  globalThis.ResizeObserver ??= NoopObserver as never;
  globalThis.IntersectionObserver ??= NoopObserver as never;
  Element.prototype.scrollIntoView ??= () => undefined;
  // The rich text editor measures its caret to scroll it into view.
  Range.prototype.getClientRects ??= () => [] as never;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as never;
  for (const size of ['clientHeight', 'offsetHeight'] as const) {
    Object.defineProperty(HTMLElement.prototype, size, {
      configurable: true,
      get: () => 800,
    });
  }
  for (const size of ['clientWidth', 'offsetWidth'] as const) {
    Object.defineProperty(HTMLElement.prototype, size, {
      configurable: true,
      get: () => 1200,
    });
  }
}

beforeEach(() => {
  // The same mocks every run, so a failure reproduces.
  faker.seed(1);
  fake.reset();
});

afterEach(() => {
  if (hasDom) cleanup();
});
