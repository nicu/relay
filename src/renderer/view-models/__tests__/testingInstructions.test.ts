import { describe, expect, it } from 'vitest';
import {
  testFieldChoice,
  testTemplatePlaceholder,
  type TestingInstructionsInfo,
} from '../testingInstructions';

const info: TestingInstructionsInfo = {
  fields: [{ id: 'cf1', name: 'Testing' }],
  testField: 'cf1',
  testTemplate: null,
};

describe('testFieldChoice', () => {
  it('shows what finding by name found', () => {
    expect(testFieldChoice(info, null).shown).toBe('Find by name · Testing');
  });

  it('shows the field picked, or its id when the site lost it', () => {
    expect(testFieldChoice(info, 'cf1').shown).toBe('Testing');
    expect(testFieldChoice(info, 'cf9').shown).toBe('cf9');
  });

  it('offers no separator before the site’s fields are known', () => {
    expect(testFieldChoice(undefined, null).options).toHaveLength(1);
    expect(testFieldChoice(info, null).options).toHaveLength(3);
  });
});

describe('testTemplatePlaceholder', () => {
  it('shows the template learned, else that it will be', () => {
    expect(testTemplatePlaceholder({ ...info, testTemplate: 'Steps:' })).toBe(
      'Steps:',
    );
    expect(testTemplatePlaceholder(info)).toBe('Learned from your issues');
  });
});
