import { describe, expect, it } from 'vitest';
import { docOutline, docSection } from './sections';

const DOC = `# Spec

Intro.

## Price lists

Upload a CSV.

\`\`\`
## not a heading
\`\`\`

### Errors

By line.

## Rollout

Behind a flag.`;

describe('a doc by section', () => {
  it('lists its headings, skipping code', () => {
    expect(
      docOutline(DOC).map((one) => [one.level, one.text, one.slug]),
    ).toEqual([
      [1, 'Spec', 'spec'],
      [2, 'Price lists', 'price-lists'],
      [3, 'Errors', 'errors'],
      [2, 'Rollout', 'rollout'],
    ]);
  });

  it('reads one section down to the next heading at its level, by text or anchor', () => {
    expect(docSection(DOC, 'price lists')?.text).toBe(
      [
        '## Price lists',
        '',
        'Upload a CSV.',
        '',
        '```',
        '## not a heading',
        '```',
        '',
        '### Errors',
        '',
        'By line.',
      ].join('\n'),
    );
    expect(docSection(DOC, '#rollout')?.text).toBe(
      '## Rollout\n\nBehind a flag.',
    );
    expect(docSection(DOC, 'Nowhere')).toBeNull();
  });
});
