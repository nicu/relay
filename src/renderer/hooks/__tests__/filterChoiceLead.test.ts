import { describe, expect, it } from 'vitest';
import { MockFace } from '../../../test/mocks/models.mock';
import { MockFilterChoice } from '../../../test/mocks/src/shared/issue-filters.mock';
import {
  Avatar,
  IssueTypeIcon,
  PropDotMark,
  StatusIcon,
} from '../../primitives';
import { filterChoiceLead } from '../filterChoiceLead';

describe('filterChoiceLead', () => {
  it('marks a status or a type', () => {
    const status = filterChoiceLead(MockFilterChoice({ status: 'todo' }));
    const type = filterChoiceLead(MockFilterChoice({ type: 'Bug' }));
    expect(status?.type).toBe(StatusIcon);
    expect(type?.type).toBe(IssueTypeIcon);
  });

  it('marks a person with their face', () => {
    const face = MockFace();
    const lead = filterChoiceLead(MockFilterChoice({ person: face }));
    expect(lead?.type).toBe(Avatar);
    expect(lead?.props).toEqual({
      name: face.name,
      src: face.avatarUrl,
      size: 'xs',
    });
  });

  it('marks a known priority, not an unknown one', () => {
    const known = filterChoiceLead(MockFilterChoice({ priority: 'High' }));
    expect(known?.type).toBe(PropDotMark);
    expect(
      filterChoiceLead(MockFilterChoice({ priority: 'Whenever' })),
    ).toBeUndefined();
  });

  it('marks nothing on a plain value', () => {
    expect(filterChoiceLead(MockFilterChoice())).toBeUndefined();
  });
});
