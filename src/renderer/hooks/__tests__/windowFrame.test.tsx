import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WindowFrameLayout } from '../../layouts/WindowFrameLayout';
import { useInspectorPresence } from '../useInspectorPresence';

function Frame({ open, place }: { open: boolean; place: string }) {
  const inspector = useInspectorPresence(open, place, <p>Peek</p>);
  return (
    <WindowFrameLayout
      sidebarMode="full"
      inspectorOpen={open}
      inspectorMotion={inspector}
      titleBar={null}
      sidebar={null}
      main={null}
      inspector={inspector.content}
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
