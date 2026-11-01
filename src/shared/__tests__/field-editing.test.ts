import { describe, expect, it } from 'vitest';
import { MockFieldSuggestion } from '../../test/mocks/src/shared/field-suggestions.mock';
import {
  fieldEditorDoc,
  fieldPlaceholder,
  suggestionPicked,
} from '../field-editing';
import { adfToEditor } from '../rich-text';

describe('fieldEditorDoc', () => {
  it('opens on nothing for an empty field', () => {
    expect(fieldEditorDoc(null, null)).toEqual(adfToEditor(null));
  });

  it('prefers Jira’s rich text over the Markdown', () => {
    const adf = {
      type: 'doc',
      version: 1,
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Rich' }] },
      ],
    };
    expect(JSON.stringify(fieldEditorDoc(adf, 'plain'))).toContain('Rich');
  });

  it('reads Markdown without rich text', () => {
    expect(JSON.stringify(fieldEditorDoc(null, 'plain'))).toContain('plain');
  });
});

describe('fieldPlaceholder', () => {
  it('asks for the description, or names the field', () => {
    expect(fieldPlaceholder('description', 'Description')).toMatch(
      /^Describe the issue/,
    );
    expect(fieldPlaceholder('customfield_1', 'Testing')).toBe(
      'Testing. Type @ to mention someone.',
    );
  });
});

describe('suggestionPicked', () => {
  const older = MockFieldSuggestion({ field: 'description', createdAt: 1 });
  const newer = MockFieldSuggestion({ field: 'customfield_1', createdAt: 2 });

  it('takes the field’s when named', () => {
    expect(suggestionPicked([older, newer], 'description')).toBe(older);
    expect(suggestionPicked([older], 'customfield_1')).toBeUndefined();
  });

  it('takes the newest otherwise', () => {
    expect(suggestionPicked([older, newer])).toBe(newer);
    expect(suggestionPicked([])).toBeUndefined();
  });
});
