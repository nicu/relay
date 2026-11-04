import { describe, expect, it } from 'vitest';
import {
  FIXTURE_PEOPLE,
  comment,
  issue,
} from '../../../test/knowledge/fixture';
import {
  code,
  decisions,
  doc,
  h,
  lines,
  mention,
  ol,
  p,
  panel,
  quote,
  table,
  ul,
} from '../../../test/knowledge/text/adf';
import { jiraText } from './jira-text';

const passages = (item: Parameters<typeof jiraText.extract>[0]) =>
  (jiraText.extract(item).passages ?? []).map(
    (one) => `${one.locator} [${one.headingPath.join(' › ')}] ${one.text}`,
  );

describe('jira-text', () => {
  it('splits a description along its structure, under its headings', () => {
    const item = issue({
      key: 'PAY-7',
      summary: 'Amex through 3DS',
      description: doc(
        p('Card brands differ in how they authenticate.'),
        h('Acceptance criteria'),
        ul('Amex cards must go through 3DS.', [
          'Visa and Mastercard:',
          'Frictionless when the issuer allows it.',
          ['Challenged otherwise.', 'At most twice.'],
        ]),
        h('Brands', 3),
        table(
          ['Brand', '3DS', 'Since'],
          ['Amex', 'required', '2.3.2'],
          ['Diners', '', ''],
        ),
        panel(p('Retry the 3DS challenge at most twice.'), ol('Then fail.')),
        quote(p('Quoted from the insurer.')),
        code('requireThreeDs(card);'),
        h('Out of scope'),
        lines('Showing the 3DS logo.', 'Sending a 3DS email.'),
      ),
    });
    expect(passages(item)).toEqual([
      'summary [] Amex through 3DS',
      'description/0 [] Card brands differ in how they authenticate.',
      'description/2.0 [Acceptance criteria] Amex cards must go through 3DS.',
      'description/2.1 [Acceptance criteria] Visa and Mastercard:',
      'description/2.1.0 [Acceptance criteria] Frictionless when the issuer allows it.',
      'description/2.1.1 [Acceptance criteria] Challenged otherwise.',
      'description/2.1.1.0 [Acceptance criteria] At most twice.',
      'description/4/row1 [Acceptance criteria › Brands] Brand: Amex · 3DS: required · Since: 2.3.2',
      'description/4/row2 [Acceptance criteria › Brands] Brand: Diners',
      'description/5/0 [Acceptance criteria › Brands] Retry the 3DS challenge at most twice.',
      'description/5/1.0 [Acceptance criteria › Brands] Then fail.',
      'description/6/0 [Acceptance criteria › Brands] Quoted from the insurer.',
      'description/9 [Out of scope] Showing the 3DS logo.\nSending a 3DS email.',
    ]);
  });

  it('reads a table without a header row cell by cell', () => {
    const item = issue({
      key: 'PAY-8',
      summary: 'Fees',
      description: doc({
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableCell', content: [p('Amex')] },
              { type: 'tableCell', content: [p('2%')] },
            ],
          },
        ],
      }),
    });
    expect(passages(item)).toContain('description/0/row0 [] Amex · 2%');
  });

  it('gives decisions the Decision heading', () => {
    const item = issue({
      key: 'PAY-9',
      summary: 'Decide',
      description: doc(
        h('Notes'),
        decisions('Amex goes through 3DS', 'Visa too'),
      ),
    });
    expect(passages(item)).toEqual([
      'summary [] Decide',
      'description/1.0 [Decision] Amex goes through 3DS',
      'description/1.1 [Decision] Visa too',
    ]);
  });

  it('keeps who wrote a passage and the issue it carries', () => {
    const [summary] = jiraText.extract(
      issue({ key: 'TRV-52', summary: 'Sell travel protection' }),
    ).passages!;
    expect(summary).toMatchObject({
      kind: 'summary',
      issueKey: 'TRV-52',
      author: FIXTURE_PEOPLE.SOFIA,
    });
  });

  it('splits a comment into paragraphs and list items', () => {
    const item = comment(
      'TRV-52',
      '10012',
      doc(
        p(
          mention('acc-liam', 'Liam Chen'),
          ' the insurer requires a policy email.',
        ),
        ul('Follow-up in TRV-61.'),
      ),
      FIXTURE_PEOPLE.LIAM,
      Date.UTC(2026, 5, 3),
    );
    const out = jiraText.extract(item).passages!;
    expect(out.map((one) => [one.locator, one.text])).toEqual([
      ['body/0', '@Liam Chen the insurer requires a policy email.'],
      ['body/1.0', 'Follow-up in TRV-61.'],
    ]);
    expect(out[0]).toMatchObject({
      kind: 'comment',
      issueKey: 'TRV-52',
      author: FIXTURE_PEOPLE.LIAM,
      writtenAt: Date.UTC(2026, 5, 3),
    });
  });

  it('proposes components, labels and an epic’s name as concepts', () => {
    expect(
      jiraText.extract(
        issue({
          key: 'PAY-1',
          summary: 'New checkout',
          issueType: 'Epic',
          components: ['Checkout'],
          labels: ['3DS'],
        }),
      ).candidates,
    ).toEqual([
      { name: 'Checkout', origin: 'component' },
      { name: '3DS', origin: 'label' },
      { name: 'New checkout', origin: 'epic' },
    ]);
    expect(
      jiraText.extract(issue({ key: 'PAY-2', summary: 'A story' })).candidates,
    ).toEqual([]);
  });

  it('gives an empty description nothing but the summary', () => {
    expect(passages(issue({ key: 'PAY-3', summary: 'Empty' }))).toEqual([
      'summary [] Empty',
    ]);
  });
});
