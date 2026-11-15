import { describe, expect, it } from 'vitest';
import type { TriageSuggestion } from '../../../shared/triage/suggest';
import { statusKind } from '../../../shared/workflow';
import { triageBlockView } from '../triageSuggestions';

describe('the Suggested block’s similar issues', () => {
  it('are issue rows, the words both summaries hold strong', () => {
    const hit: TriageSuggestion = {
      kind: 'sameWords',
      value: 'EXPE-15',
      label: 'Basic Filtering in Experiences',
      status: { name: 'Done', category: 'done' },
      words: ['filtering', 'experiences'],
      evidence: [],
    };
    const [row] = triageBlockView([hit]).sameWords;
    expect(row.key).toBe('EXPE-15');
    expect(row.view).toMatchObject({
      key: 'EXPE-15',
      summary: 'Basic Filtering in Experiences',
      // Its status as every row draws it.
      status: statusKind({ id: '', name: 'Done', category: 'done' }),
    });
    expect(
      row.view.runs?.filter((run) => run.hit).map((run) => run.text),
    ).toEqual(['Filtering', 'Experiences']);
  });
});
