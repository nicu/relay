// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  assigneeOf,
  nameOf,
  namesOf,
  rawFields,
  relatedOf,
} from '../issue-fields';

const noMarkers = { stored: () => null, markers: new Map() };
const linked = (key: string, status = 'To Do') => ({
  key,
  fields: {
    summary: `${key} summary`,
    status: { id: '1', name: status, statusCategory: { key: 'new' } },
    issuetype: { name: 'Task' },
  },
});

describe('reading a stored payload', () => {
  it('survives what Jira left out', () => {
    expect(rawFields(null)).toEqual({});
    expect(nameOf(undefined)).toBeUndefined();
    expect(namesOf(undefined)).toEqual([]);
    expect(assigneeOf(null, 'me')).toBeUndefined();
  });

  it('knows who the user is', () => {
    const person = { accountId: 'me', displayName: 'Alex' };
    expect(assigneeOf(person, 'me')).toMatchObject({
      id: 'me',
      name: 'Alex',
      isMe: true,
    });
    expect(assigneeOf(person, 'other')).toMatchObject({ isMe: false });
  });
});

describe('relatedOf', () => {
  it('reads a link from this side of it', () => {
    const type = { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };
    const [by, blocks] = relatedOf(
      {
        issuelinks: [
          { id: 'l1', type, inwardIssue: linked('A-1') },
          { id: 'l2', type, outwardIssue: linked('A-2') },
        ],
      },
      noMarkers,
    );
    expect(by).toMatchObject({ key: 'A-1', linkId: 'l1', blocking: 'by' });
    expect(blocks).toMatchObject({
      key: 'A-2',
      linkId: 'l2',
      blocking: 'blocks',
    });
  });

  it('shows a linked issue as the app holds it now', () => {
    const [one] = relatedOf(
      { subtasks: [linked('A-3', 'To Do')] },
      {
        markers: new Map(),
        stored: () =>
          ({
            summary: 'Fresh',
            issue_type: 'Bug',
            status_id: '9',
            status_name: 'Done',
            status_category: 'done',
          }) as never,
      },
    );
    expect(one).toMatchObject({
      summary: 'Fresh',
      status: { id: '9', name: 'Done', category: 'done' },
    });
  });
});
