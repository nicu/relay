import { describe, expect, it } from 'vitest';
import type { SameFiles } from '../../../shared/knowledge/evidence';
import { MockIssue } from '../../../test/mocks/models.mock';
import { fileReason, overlapIssues, overlapTags } from '../evidence';

const ref = (key: string, category: 'indeterminate' | 'done') => ({
  key,
  summary: `${key} summary`,
  type: 'Story',
  status: category === 'done' ? 'Done' : 'In Progress',
  category,
});

describe('the Overlapping work tab’s pills', () => {
  it('name the rarest file shared and how many more, each file’s issues in the tooltip', () => {
    const work: SameFiles = {
      commits: ['4c9a1e0'],
      issues: [
        {
          issue: ref('NW-250', 'indeterminate'),
          files: ['src/emails/send.ts'],
          fileIssues: [2],
          weight: 1,
          at: 2,
          evidence: { text: 'NW-250 changed src/emails/send.ts…' },
        },
        {
          issue: ref('NW-248', 'done'),
          files: ['src/emails/send.ts', 'src/suppliers/emails.ts'],
          fileIssues: [2, 2],
          weight: 1,
          at: 1,
          evidence: { text: 'NW-248 changed both…' },
        },
      ],
    };
    const tags = overlapTags(work);
    expect(tags.get('NW-250')).toEqual({
      label: 'send.ts',
      tone: 'muted',
      title: 'NW-250 changed src/emails/send.ts…',
      reasons: ['Both changed src/emails/send.ts · no other issue did'],
    });
    expect(tags.get('NW-248')?.label).toBe('send.ts +1');
    expect(fileReason('src/i18n/en.json', 14)).toBe(
      'Both changed src/i18n/en.json · 14 issues did',
    );
  });

  it('are none without evidence', () => {
    expect(overlapTags(null).size).toBe(0);
  });
});

describe('the Overlapping work tab’s issues', () => {
  it('are the stored ones as stored, and the rest as knowledge names them', () => {
    const work: SameFiles = {
      commits: ['4c9a1e0'],
      issues: [
        {
          issue: ref('NW-250', 'indeterminate'),
          files: ['src/emails/send.ts'],
          fileIssues: [2],
          weight: 1,
          at: 2,
          evidence: { text: '' },
        },
        {
          issue: ref('NW-248', 'done'),
          files: ['src/emails/send.ts'],
          fileIssues: [2],
          weight: 1,
          at: 1,
          evidence: { text: '' },
        },
      ],
    };
    const stored = MockIssue({ key: 'NW-250', summary: 'As stored' });
    const [first, second] = overlapIssues(work, [stored]);
    expect(first).toBe(stored);
    // Closed work no list keeps: a row all the same.
    expect(second).toMatchObject({
      key: 'NW-248',
      summary: 'NW-248 summary',
      projectKey: 'NW',
      status: { name: 'Done', category: 'done' },
    });
  });
});
