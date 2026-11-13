import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readIssueCursor, setIssueCursor } from '../useIssueCursor';
import { renameInSnapshots, useTabSnapshots } from '../useTabSnapshots';

function Window({ shown, open }: { shown: string; open: string[] }) {
  useTabSnapshots(shown, open, () => document.body);
  return null;
}

describe('tab snapshots', () => {
  it('starts a new tab with nothing selected, and gives a draft its new key', () => {
    const { rerender } = render(<Window shown="a" open={['a']} />);
    act(() => setIssueCursor({ view: 'my-work', key: 'NEW-1' }));

    // A new tab: the selection of the one before isn't its.
    rerender(<Window shown="b" open={['a', 'b']} />);
    expect(readIssueCursor().key).toBeNull();

    // The draft got its key while tab A wasn't shown: A finds it there.
    renameInSnapshots('NEW-1', 'ONE-50');
    rerender(<Window shown="a" open={['a', 'b']} />);
    expect(readIssueCursor()).toEqual({ view: 'my-work', key: 'ONE-50' });
  });
});
