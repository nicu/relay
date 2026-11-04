import { describe, expect, it } from 'vitest';
import { generalInstructions, issueInstructions } from '../prompts';

describe('instructions', () => {
  it('tell every chat how to read an issue the user mentions', () => {
    for (const text of [
      issueInstructions(null, 'PAY-12'),
      generalInstructions({ kind: 'myWork' }, false),
    ]) {
      expect(text).toContain('#PAY-12');
      expect(text).toContain('get_issue');
      expect(text).toContain('parent = PAY-12');
    }
  });
});
