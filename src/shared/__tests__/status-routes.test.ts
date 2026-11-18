import { describe, expect, it } from 'vitest';
import {
  routeStatuses,
  routeVia,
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
    const route = routeStatuses(['approved', 'construction'], named);
    expect(route && routeVia(route)).toBe('via Approved');
    expect(routeStatuses(['approved', 'unknown'], named)).toBeNull();
  });
});
