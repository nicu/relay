import { describe, expect, it } from 'vitest';
import { MockIssueStatus } from '../../../test/mocks/models.mock';
import { MockProjectStatuses } from '../../../test/mocks/rules.mock';
import {
  isStatusKey,
  siteStatuses,
  staleStatuses,
  statusChoices,
  statusFromKey,
  statusNames,
} from '../statuses';

const done = MockIssueStatus({ id: '3', name: 'Done', category: 'done' });
const todo = MockIssueStatus({ id: '1', name: 'To Do', category: 'new' });
const review = (id: string) =>
  MockIssueStatus({ id, name: 'Review', category: 'indeterminate' });
const projects = [
  MockProjectStatuses({ projectKey: 'PAY', statuses: [done, review('2')] }),
  MockProjectStatuses({ projectKey: 'APP', statuses: [todo, review('7')] }),
];

describe('statusChoices', () => {
  it('lists one per name, To do → In progress → Done', () => {
    const choices = statusChoices(projects);
    expect(choices.map((c) => c.name)).toEqual(['To Do', 'Review', 'Done']);
    expect(choices[1]).toMatchObject({
      ids: ['2', '7'],
      projects: ['PAY', 'APP'],
    });
  });

  it('keeps to one project when asked', () => {
    const names = statusChoices(projects, 'app').map((c) => c.name);
    expect(names).toEqual(['To Do', 'Review']);
  });
});

describe('statusFromKey', () => {
  const choices = statusChoices(projects);

  it('saves the id of a name that is one status', () => {
    expect(statusFromKey(choices, 'done')).toEqual({ id: '3', name: 'Done' });
  });

  it('saves only the name of one shared by several', () => {
    expect(statusFromKey(choices, 'review')).toEqual({
      id: '',
      name: 'Review',
    });
  });

  it('has nothing for a name the site lacks', () => {
    expect(statusFromKey(choices, 'gone')).toBeNull();
  });

  it('matches a saved ref by id, through a rename', () => {
    expect(isStatusKey(choices, { id: '3', name: 'Closed' }, 'done')).toBe(
      true,
    );
  });
});

describe('statusNames', () => {
  it('maps each status id to its name', () => {
    expect(statusNames(projects).get('7')).toBe('Review');
  });
});

describe('staleStatuses', () => {
  const site = siteStatuses(projects);

  it('finds a renamed status by its id', () => {
    const ref = { id: '3', name: 'Closed' };
    expect(staleStatuses([ref], site, true)).toEqual([{ ref, now: 'Done' }]);
  });

  it('finds one the site lacks, once the statuses are read', () => {
    const ref = { id: '9', name: 'Gone' };
    expect(staleStatuses([ref], site, true)).toEqual([{ ref }]);
    expect(staleStatuses([ref], site, false)).toEqual([]);
  });

  it('passes a status saved by name the site has', () => {
    expect(staleStatuses([{ id: '', name: 'Review' }], site, true)).toEqual([]);
  });
});
