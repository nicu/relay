// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { workedAt } from '../inbox';

const history = (
  created: string,
  author: string,
  items: { fieldId: string; from?: string; to?: string }[] = [
    { fieldId: 'status' },
  ],
) => ({ created, author: { accountId: author }, items });

describe('work the changelog shows', () => {
  it('the latest change of mine, or the assignee changing to or from me', () => {
    const dto = {
      changelog: {
        histories: [
          history('2026-11-01T10:00:00.000Z', 'me'),
          history('2026-11-03T10:00:00.000Z', 'lead', [
            { fieldId: 'assignee', from: 'me', to: 'tester' },
          ]),
          history('2026-11-05T10:00:00.000Z', 'lead'),
        ],
      },
    };
    expect(workedAt(dto, 'me')).toBe(Date.parse('2026-11-03T10:00:00.000Z'));
  });

  it('none of mine: null', () => {
    const dto = {
      changelog: { histories: [history('2026-11-05T10:00:00.000Z', 'lead')] },
    };
    expect(workedAt(dto, 'me')).toBeNull();
    expect(workedAt({}, 'me')).toBeNull();
  });
});
