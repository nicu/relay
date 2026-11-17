import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVirtualWindow } from '../useVirtualWindow';

const keys = Array.from({ length: 100 }, (_, index) => `row-${index}`);

function List() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = useVirtualWindow({
    scrollRef,
    keys,
    estimateSize: () => 40,
    overscan: 0,
  });
  return (
    <div ref={scrollRef} data-testid="scroller">
      <span data-testid="top">{virtual.scrollTop}</span>
      <span data-testid="first">{virtual.items[0]?.key}</span>
    </div>
  );
}

describe('useVirtualWindow', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  // The rows a fast scroll brings into view are drawn before the frame is
  // painted, not a render later.
  it('draws a scroll at once, in the scroll event', () => {
    const { getByTestId } = render(<List />);
    const scroller = getByTestId('scroller');
    Object.defineProperty(scroller, 'clientHeight', { value: 200 });
    scroller.scrollTop = 400;
    scroller.dispatchEvent(new Event('scroll'));
    expect(getByTestId('top').textContent).toBe('400');
    expect(getByTestId('first').textContent).toBe('row-10');
  });
});
