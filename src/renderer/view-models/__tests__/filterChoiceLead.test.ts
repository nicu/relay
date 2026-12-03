import { describe, expect, it } from 'vitest';
import { MockFace } from '../../../test/mocks/models.mock';
import { MockFilterChoice } from '../../../test/mocks/src/shared/issue-filters.mock';
import { RELEASE_WHEN_CHOICES } from '../../../shared/release-schedule';
import {
  Avatar,
  Dot,
  IssueTypeIcon,
  ReleaseIcon,
  PropDotMark,
  StatusIcon,
} from '../../primitives';
import { filterChoiceLead } from '../menuLeads';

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

  it('marks a release by its standing, whatever its progress', () => {
    const lead = (role: 'recent' | 'current' | null, late = false) =>
      filterChoiceLead(
        MockFilterChoice({
          count: 2,
          release: {
            standing: 'current',
            place: { role, late },
            date: null,
            done: 2,
          },
        }),
      );
    // All its issues done: still its standing's mark, not a ✓.
    expect(lead('current')?.props).toEqual({
      place: { role: 'current', late: false },
    });
    expect(lead('current', true)?.props).toEqual({
      place: { role: 'current', late: true },
    });
    expect(lead(null)?.props).toEqual({ place: { role: null, late: false } });
  });

  it('marks Upcoming, Next release and Late, and No release with a dot', () => {
    for (const choice of RELEASE_WHEN_CHOICES) {
      const lead = filterChoiceLead(MockFilterChoice(choice));
      expect(lead?.type, choice.label).toBe(ReleaseIcon);
      expect(lead?.props).toEqual({ place: choice.releaseMark });
    }
    const none = filterChoiceLead(MockFilterChoice({ releaseMark: null }));
    expect(none?.type).toBe(Dot);
  });
});
