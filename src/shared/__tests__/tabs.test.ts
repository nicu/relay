import { describe, expect, it } from 'vitest';
import { normalizeTabs } from '../tabs';

describe('tabs saved before Group tabs by', () => {
  it('reads an epic group’s epicKey as its automatic group', () => {
    const state = normalizeTabs({
      tabs: [{ key: 'NW-2', pinned: false, groupId: 'g' }],
      groups: [
        { id: 'g', name: 'Login', color: 2, collapsed: false, epicKey: 'NW-1' },
      ],
    });
    expect(state.groups[0].auto).toBe('epic:NW-1');
  });
});
