import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import type { StoredEvent } from '../../db/inbox';
import { changeKinds, evaluate } from '../evaluate';
import { workContext, type IssueFacts } from '../facts';
import { changeRule, DONE, ME, NOW, OTHER } from './world';

/** Jira names the field `assignee`; some sources write `Assignee`. */
const handedOver = (field: string): StoredEvent => ({
  id: 'e1',
  issueKey: 'PAY-1',
  type: 'field',
  field,
  fromId: ME,
  toId: OTHER.id,
  to: OTHER.name,
  actor: OTHER,
  at: NOW,
});

const issue: IssueFacts = {
  key: 'PAY-1',
  summary: 'Fix it',
  projectKey: 'PAY',
  status: DONE,
  issueType: 'Task',
  assigneeId: OTHER.id,
  watching: false,
  workedOn: false,
  labels: [],
  fixVersions: [],
  components: [],
  updatedAt: NOW,
  testInstructions: 'unknown',
};

describe('an assignee change, whatever the field name’s case', () => {
  it.each(['assignee', 'Assignee'])('%s: unassigned, and to whom', (field) => {
    const event = handedOver(field);
    expect(changeKinds(event, ME)).toEqual(['unassigned', 'field']);
    const rule = changeRule({
      id: 'r',
      then: [],
      event: [
        {
          field: 'assignedTo',
          op: 'is',
          value: [OTHER],
        },
      ],
    });
    const { matched } = evaluate(
      rule,
      { kind: 'event', issue, event },
      { me: ME, now: NOW, work: workContext(DEFAULT_PREFERENCES) },
    );
    expect(matched).toBe(true);
  });
});
