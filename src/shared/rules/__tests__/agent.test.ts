import { describe, expect, it } from 'vitest';
import { MockIssueStatus } from '../../../test/mocks/models.mock';
import { MockProjectStatuses } from '../../../test/mocks/rules.mock';
import { findStatuses } from '../agent';

const review = (id: string) =>
  MockIssueStatus({ id, name: 'In Review', category: 'indeterminate' });
const projects = [
  MockProjectStatuses({ projectKey: 'PAY', statuses: [review('2')] }),
  MockProjectStatuses({ projectKey: 'APP', statuses: [review('7')] }),
];

describe('findStatuses', () => {
  it('matches one name across projects by name, as the picker saves it', () => {
    const [match] = findStatuses(projects, 'review');
    expect(match.status).toEqual({ id: '', name: 'In Review' });
    expect(match.projects).toEqual(['PAY', 'APP']);
  });

  it('keeps the id and project of a status in one project', () => {
    const [match] = findStatuses(projects, 'in review', 'pay');
    expect(match).toMatchObject({
      status: { id: '2', name: 'In Review', projectKey: 'PAY' },
      score: 1,
    });
  });
});
