import { describe, expect, it } from 'vitest';
import type { IssueStatus } from '../data/models';
import {
  orderRoutes,
  routePath,
  routeStatuses,
  routeSummary,
  statusRoutes,
  type StatusEdge,
} from '../status-routes';

// Moves seen on a project: Stories go Backlog → Approved → Construction;
// Bugs also Backlog → Triaged → Construction.
const edges: StatusEdge[] = [
  { from: 'backlog', to: 'approved', type: 'Story' },
  { from: 'approved', to: 'construction', type: 'Story' },
  { from: 'backlog', to: 'triaged', type: 'Bug' },
  { from: 'triaged', to: 'construction', type: 'Bug' },
  { from: 'construction', to: 'review', type: 'Bug' },
];

describe('statusRoutes', () => {
  it('finds the shortest walk to each status, the type’s own moves first', () => {
    const routes = statusRoutes(edges, 'backlog', 'Story');
    expect(routes.get('construction')).toEqual(['approved', 'construction']);
    // Only another type's move leads on to Review: the shortest walk there.
    expect(routes.get('review')).toEqual([
      'approved',
      'construction',
      'review',
    ]);
    expect(statusRoutes(edges, 'backlog', 'Bug').get('construction')).toEqual([
      'triaged',
      'construction',
    ]);
  });

  it('stops at the longest walk offered', () => {
    expect(statusRoutes(edges, 'backlog', 'Story', 1).has('construction')).toBe(
      false,
    );
  });

  it('names a route, and what it passes through', () => {
    const named = new Map([
      [
        'approved',
        {
          id: 'approved',
          name: 'Approved',
          category: 'indeterminate' as const,
        },
      ],
      [
        'construction',
        {
          id: 'construction',
          name: 'Construction',
          category: 'indeterminate' as const,
        },
      ],
    ]);
    expect(routeStatuses(['approved', 'construction'], named)).toEqual([
      named.get('approved'),
      named.get('construction'),
    ]);
    expect(routeStatuses(['approved', 'unknown'], named)).toBeNull();
  });
});

const status = (name: string): IssueStatus => ({
  id: name.toLowerCase(),
  name,
  category: 'indeterminate',
});

describe('a route as offered', () => {
  const route = {
    to: status('Construction'),
    via: [status('Approved'), status('Engineering')],
  };

  it('says how many moves and where it goes first; the whole walk apart', () => {
    expect(routeSummary(route)).toBe('3 moves · via Approved');
    expect(routeSummary({ to: status('Done'), via: [] })).toBe('1 move');
    expect(routePath(status('To Do'), route)).toBe(
      'To Do → Approved → Engineering → Construction',
    );
  });

  it('puts the column’s namesake first, then the shortest', () => {
    const inProgress = { to: status('In Progress'), via: [status('Backlog')] };
    const engineering = {
      to: status('Engineering'),
      via: [status('Approved')],
    };
    const ordered = orderRoutes(
      [route, engineering, inProgress],
      'In progress',
    );
    expect(ordered.map((each) => each.to.name)).toEqual([
      'In Progress',
      'Engineering',
      'Construction',
    ]);
    expect(
      orderRoutes([route, engineering]).map((each) => each.to.name),
    ).toEqual(['Engineering', 'Construction']);
  });
});
