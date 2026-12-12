import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDragReorder } from '../useDragReorder';

const ids = ['a', 'b', 'c'];

/** Three rows, each saying where a drop over it would go. */
function Rows({
  onReorder,
  after,
}: {
  onReorder: (ids: string[]) => void;
  after?: boolean;
}) {
  const { rowProps } = useDragReorder(ids, onReorder, { after });
  return ids.map((id) => {
    const { dragging, drop, ...handlers } = rowProps(id);
    return (
      <div
        key={id}
        data-testid={id}
        data-dragging={dragging}
        data-drop={drop ?? ''}
        draggable
        {...handlers}
      />
    );
  });
}

// Every row 20px tall from the top: y 4 is its top half, y 16 its bottom.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 100,
    bottom: 20,
    width: 100,
    height: 20,
    toJSON: () => ({}),
  });
});

const dataTransfer = { effectAllowed: 'none', setData: () => {} };

// jsdom has no DragEvent, so the pointer's height goes on by hand.
function dragOver(row: HTMLElement, clientY: number) {
  const event = createEvent.dragOver(row);
  Object.defineProperty(event, 'clientY', { value: clientY });
  fireEvent(row, event);
}

/** Drags `from` over `to` at `y` and drops it; where it showed it would go. */
function dragOnto(after: boolean | undefined, from: string, to: string, y = 4) {
  const onReorder = vi.fn();
  render(<Rows onReorder={onReorder} after={after} />);
  fireEvent.dragStart(screen.getByTestId(from), { dataTransfer });
  dragOver(screen.getByTestId(to), y);
  const drop = screen.getByTestId(to).dataset.drop;
  // A drop happens where the last move was.
  const event = createEvent.drop(screen.getByTestId(to));
  Object.defineProperty(event, 'clientY', { value: y });
  fireEvent(screen.getByTestId(to), event);
  return { drop, onReorder };
}

describe('useDragReorder', () => {
  it('drops where the drop happens, not where the last move was', () => {
    const onReorder = vi.fn();
    render(<Rows onReorder={onReorder} />);
    fireEvent.dragStart(screen.getByTestId('a'), { dataTransfer });
    // Over c's bottom half, then dropped on its top half with no move
    // between (a fast drop: the hint still says after).
    dragOver(screen.getByTestId('c'), 16);
    const event = createEvent.drop(screen.getByTestId('c'));
    Object.defineProperty(event, 'clientY', { value: 4 });
    fireEvent(screen.getByTestId('c'), event);
    expect(onReorder).toHaveBeenCalledWith(['b', 'a', 'c']);
  });

  it('drops before a row from its top half', () => {
    const { drop, onReorder } = dragOnto(undefined, 'a', 'c', 4);
    expect(drop).toBe('before');
    expect(onReorder).toHaveBeenCalledWith(['b', 'a', 'c']);
  });

  it('drops after a row from its bottom half', () => {
    const { drop, onReorder } = dragOnto(undefined, 'a', 'c', 16);
    expect(drop).toBe('after');
    expect(onReorder).toHaveBeenCalledWith(['b', 'c', 'a']);
  });

  it('drops only before a row with after: false, wherever it is over', () => {
    const { drop, onReorder } = dragOnto(false, 'c', 'a', 16);
    expect(drop).toBe('before');
    expect(onReorder).toHaveBeenCalledWith(['c', 'a', 'b']);
  });

  it('clears the drag once dropped', () => {
    dragOnto(false, 'a', 'c');
    expect(screen.getByTestId('a').dataset.dragging).toBe('false');
    expect(screen.getByTestId('c').dataset.drop).toBe('');
  });

  it('shows no drop on the dragged row itself', () => {
    const onReorder = vi.fn();
    render(<Rows onReorder={onReorder} after={false} />);
    fireEvent.dragStart(screen.getByTestId('b'), { dataTransfer });
    dragOver(screen.getByTestId('b'), 4);
    expect(screen.getByTestId('b').dataset.drop).toBe('');
    fireEvent.drop(screen.getByTestId('b'));
    expect(onReorder).not.toHaveBeenCalled();
  });

  it('forgets the drop when the drag leaves the row', () => {
    render(<Rows onReorder={vi.fn()} after={false} />);
    fireEvent.dragStart(screen.getByTestId('a'), { dataTransfer });
    dragOver(screen.getByTestId('c'), 4);
    expect(screen.getByTestId('c').dataset.drop).toBe('before');
    fireEvent.dragLeave(screen.getByTestId('c'));
    expect(screen.getByTestId('c').dataset.drop).toBe('');
  });
});
