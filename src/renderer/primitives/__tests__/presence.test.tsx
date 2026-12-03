import { act, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leaveCopy, usePresence } from '../presence';

/** An animation whose end the test decides. */
function pendingAnimation() {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const animation = {
    finished,
    effect: { getComputedTiming: () => ({ iterations: 1 }) },
  } as unknown as Animation;
  return { animation, finish };
}

function reduceMotion(reduced: boolean) {
  window.matchMedia = vi.fn(
    (query: string) =>
      ({ matches: reduced && query.includes('reduce') }) as MediaQueryList,
  );
}

afterEach(() => {
  // jsdom has neither; a test that gave one takes it back.
  delete (Element.prototype as Partial<Element>).getAnimations;
  delete (window as Partial<Window>).matchMedia;
});

describe('usePresence', () => {
  it('starts shown when mounted open, gone when closed, animating neither', () => {
    expect(renderHook(() => usePresence(true)).result.current.state).toBe(
      'shown',
    );
    const closed = renderHook(() => usePresence(false)).result.current;
    expect(closed.state).toBe('gone');
    expect(closed.mounted).toBe(false);
  });

  it('enters, then shows once its animation ends', async () => {
    const run = pendingAnimation();
    Element.prototype.getAnimations = () => [run.animation];
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: false },
    });
    // A node for the hook's ref, as the primitive's element would be.
    result.current.ref.current = document.createElement('div');
    rerender({ open: true });
    expect(result.current.state).toBe('entering');
    expect(result.current.mounted).toBe(true);
    await act(async () => run.finish());
    expect(result.current.state).toBe('shown');
  });

  it('stays mounted while leaving and is gone after', async () => {
    reduceMotion(false);
    const run = pendingAnimation();
    Element.prototype.getAnimations = () => [run.animation];
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    result.current.ref.current = document.createElement('div');
    rerender({ open: false });
    expect(result.current.state).toBe('leaving');
    expect(result.current.mounted).toBe(true);
    await act(async () => run.finish());
    expect(result.current.state).toBe('gone');
    expect(result.current.mounted).toBe(false);
  });

  it('goes at once when nothing animates (none in CSS, or jsdom)', async () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    await act(async () => rerender({ open: false }));
    expect(result.current.state).toBe('gone');
  });

  it('goes at once with reduced motion, whatever the CSS', () => {
    reduceMotion(true);
    const run = pendingAnimation();
    Element.prototype.getAnimations = () => [run.animation];
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    result.current.ref.current = document.createElement('div');
    rerender({ open: false });
    expect(result.current.state).toBe('gone');
  });

  it('comes back when reopened while leaving, the old exit forgotten', async () => {
    reduceMotion(false);
    const leave = pendingAnimation();
    const enter = pendingAnimation();
    let current = leave;
    Element.prototype.getAnimations = () => [current.animation];
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    result.current.ref.current = document.createElement('div');
    rerender({ open: false });
    current = enter;
    rerender({ open: true });
    expect(result.current.state).toBe('entering');
    // The exit ending late changes nothing.
    await act(async () => leave.finish());
    expect(result.current.state).toBe('entering');
    await act(async () => enter.finish());
    expect(result.current.state).toBe('shown');
  });

  it('shows and goes at once when told the change is instant', () => {
    reduceMotion(false);
    Element.prototype.getAnimations = () => [pendingAnimation().animation];
    const { result, rerender } = renderHook(
      ({ open, instant }) => usePresence(open, instant),
      { initialProps: { open: false, instant: true } },
    );
    result.current.ref.current = document.createElement('div');
    rerender({ open: true, instant: true });
    expect(result.current.state).toBe('shown');
    rerender({ open: false, instant: true });
    expect(result.current.state).toBe('gone');
    expect(result.current.mounted).toBe(false);
  });

  it('ignores endless animations (a spinner inside)', async () => {
    const spinner = {
      finished: new Promise(() => {}),
      effect: { getComputedTiming: () => ({ iterations: Infinity }) },
    } as unknown as Animation;
    Element.prototype.getAnimations = () => [spinner];
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: false },
    });
    result.current.ref.current = document.createElement('div');
    await act(async () => rerender({ open: true }));
    expect(result.current.state).toBe('shown');
  });
});

describe('leaveCopy', () => {
  function Panel({ id }: { id: string }) {
    return (
      <div data-testid="panel" id={id} role="dialog" aria-label="Panel">
        <button type="button" data-testid="panel-ok">
          OK
        </button>
      </div>
    );
  }

  it('leaves an inert, unnamed copy that goes once its animation ends', async () => {
    reduceMotion(false);
    const run = pendingAnimation();
    Element.prototype.getAnimations = () => [run.animation];
    const view = render(<Panel id="one" />);
    const panel = view.getByTestId('panel');
    leaveCopy([panel], 'leaving');
    view.unmount();
    await act(async () => undefined);
    const copy = document.body.querySelector('.leaving') as HTMLElement;
    expect(copy).not.toBeNull();
    expect(copy.inert).toBe(true);
    expect(copy.getAttribute('aria-hidden')).toBe('true');
    // Nothing can find it as the real one.
    expect(document.querySelector('[data-testid]')).toBeNull();
    expect(document.getElementById('one')).toBeNull();
    await act(async () => run.finish());
    expect(document.body.querySelector('.leaving')).toBeNull();
  });

  it('makes no copy of what stayed on the page (StrictMode, a move)', async () => {
    reduceMotion(false);
    const view = render(<Panel id="two" />);
    leaveCopy([view.getByTestId('panel')], 'leaving');
    await act(async () => undefined);
    expect(document.body.querySelector('.leaving')).toBeNull();
    view.unmount();
  });

  it('makes none with reduced motion', async () => {
    reduceMotion(true);
    const view = render(<Panel id="three" />);
    leaveCopy([view.getByTestId('panel')], 'leaving');
    view.unmount();
    await act(async () => undefined);
    expect(document.body.querySelector('.leaving')).toBeNull();
  });
});
