import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WindowFrameLayout } from '../WindowFrameLayout';

function Frame({ open, place }: { open: boolean; place: string }) {
  return (
    <WindowFrameLayout
      sidebarMode="full"
      inspectorOpen={open}
      place={place}
      titleBar={null}
      sidebar={null}
      main={null}
      inspector={<p>Peek</p>}
    />
  );
}

const panel = () => screen.getByTestId('window-frame-inspector');

describe('the window’s right panel', () => {
  it('is simply there when another tab or page brings it', () => {
    const { rerender } = render(<Frame open={false} place="tab-a:my-work" />);
    rerender(<Frame open place="tab-b:my-work" />);
    expect(panel().className).not.toContain('entering');
  });

  it('slides in only for a toggle on the same page', () => {
    const { rerender } = render(<Frame open={false} place="tab-a:my-work" />);
    rerender(<Frame open place="tab-a:my-work" />);
    expect(panel().className).toContain('entering');
  });
});
